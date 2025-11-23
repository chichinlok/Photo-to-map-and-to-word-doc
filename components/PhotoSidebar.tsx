import React, { useRef, useState } from 'react';
import { PhotoData, MapBounds } from '../types';
import { extractGPSFromImage } from '../services/exifService';
import { analyzeLocationWithGemini } from '../services/geminiService';
import { generateWordDocument, generateWordFromTemplate, generateMapOverlayDoc } from '../services/wordService';
import { LucideUpload, LucideMapPin, LucideSparkles, LucideTrash2, LucideLoader2, LucidePen, LucideFileText, LucideFileUp, LucideUndo, LucideLocateFixed, LucidePlusCircle, LucideX, LucideGripVertical, LucideImage, LucideCamera, LucideCrop } from 'lucide-react';
// @ts-ignore
import html2canvas from 'html2canvas';
import MapViewer from './MapViewer';

interface PhotoSidebarProps {
  photos: PhotoData[];
  setPhotos: React.Dispatch<React.SetStateAction<PhotoData[]>>;
  selectedPhotoId: string | null;
  onSelectPhoto: (id: string | null) => void;
  mapBounds: MapBounds | null;
  mapContainerRef: React.RefObject<HTMLDivElement | null>;
}

const PhotoSidebar: React.FC<PhotoSidebarProps> = ({ photos, setPhotos, selectedPhotoId, onSelectPhoto, mapBounds, mapContainerRef }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const templateInputRef = useRef<HTMLInputElement>(null);
  const insertInputRef = useRef<HTMLInputElement>(null);
  // Track where to insert new photo (index)
  const [insertAtIndex, setInsertAtIndex] = useState<number | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [templateFile, setTemplateFile] = useState<File | null>(null);
  
  // Drag and drop state
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Selection Mode State
  const [isSelectingArea, setIsSelectingArea] = useState(false);
  const [pendingExportConfig, setPendingExportConfig] = useState<{ format: 'A4' | 'A3', orientation: 'portrait' | 'landscape' } | null>(null);

  const handleNameChange = (id: string, newName: string) => {
    setPhotos(prev => prev.map(p => p.id === id ? { ...p, name: newName } : p));
  };

  const resequencePhotos = (photoList: PhotoData[]): PhotoData[] => {
      let currentSequence = 1;
      return photoList.map(photo => {
        // Skip deleted photos in the numbering sequence logic, but keep them in array
        if (photo.isDeleted) return photo;

        const newSequence = currentSequence++;
        let newName = photo.name;

        // If the name follows the standard pattern "Photo direction X", update it
        const pattern = /^Photo direction \d+$/;
        if (pattern.test(photo.name)) {
          newName = `Photo direction ${newSequence}`;
        }
        // If it was a restored photo (name reset to Photo direction 0), ensure it gets picked up
        if (photo.name === 'Photo direction 0') {
             newName = `Photo direction ${newSequence}`;
        }

        return {
          ...photo,
          sequenceNumber: newSequence,
          name: newName
        };
      });
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>, targetIndex?: number) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setIsProcessing(true);
    
    try {
      const fileArray: File[] = Array.from(files);

      // Filter duplicates
      const uniqueFiles = fileArray.filter(newFile => {
        const isDuplicate = photos.some(existingPhoto => 
          !existingPhoto.isDeleted &&
          existingPhoto.file.name === newFile.name &&
          existingPhoto.file.size === newFile.size &&
          existingPhoto.file.lastModified === newFile.lastModified
        );
        return !isDuplicate;
      });

      if (uniqueFiles.length === 0) {
        setIsProcessing(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (insertInputRef.current) insertInputRef.current.value = '';
        return;
      }

      // Process new photos
      const newPhotos = await Promise.all(
        uniqueFiles.map(async (file: File) => {
          const coords = await extractGPSFromImage(file);
          return {
            id: crypto.randomUUID(),
            file: file,
            previewUrl: URL.createObjectURL(file),
            name: `Photo direction 0`, // Placeholder, will be fixed by resequence
            sequenceNumber: 0, 
            coordinates: coords,
            aiAnalysis: undefined
          };
        })
      );

      setPhotos(prev => {
          let updatedList = [...prev];
          
          if (targetIndex !== undefined && targetIndex !== null) {
              const insertPos = Math.min(Math.max(0, targetIndex), updatedList.length);
              updatedList.splice(insertPos, 0, ...newPhotos);
          } else {
              updatedList = [...updatedList, ...newPhotos];
          }

          return resequencePhotos(updatedList);
      });

      // Always select the first newly uploaded photo to jump the map to its location
      if (newPhotos.length > 0) {
        onSelectPhoto(newPhotos[0].id);
      }
    } catch (error) {
      console.error("Error processing photos:", error);
      alert("Failed to process some photos.");
    } finally {
      setIsProcessing(false);
      setInsertAtIndex(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (insertInputRef.current) insertInputRef.current.value = '';
    }
  };

  const triggerInsert = (index: number) => {
      setInsertAtIndex(index);
      insertInputRef.current?.click();
  };

  const handleTemplateUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      setTemplateFile(files[0]);
    }
  };

  const handleAnalyze = async (photo: PhotoData) => {
    setPhotos(prev => prev.map(p => p.id === photo.id ? { ...p, isAnalyzing: true } : p));
    const analysis = await analyzeLocationWithGemini(photo);
    setPhotos(prev => prev.map(p => p.id === photo.id ? { ...p, isAnalyzing: false, aiAnalysis: analysis } : p));
  };

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    
    setPhotos(prev => {
      // 1. Mark target photo as deleted
      const markedPhotos = prev.map(p => {
        if (p.id === id) {
          return { 
            ...p, 
            isDeleted: true, 
            originalName: p.name, 
            name: "Deleted photo" 
          };
        }
        return p;
      });
      
      // 2. Re-sequence
      return resequencePhotos(markedPhotos);
    });

    if (selectedPhotoId === id) onSelectPhoto(null);
  };

  const handleRestore = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();

    setPhotos(prev => {
       // 1. Un-delete
       const restoredPhotos = prev.map(p => {
         if (p.id === id) {
           return {
             ...p,
             isDeleted: false,
             name: p.originalName || `Photo direction 0` 
           };
         }
         return p;
       });

       // 2. Re-sequence
       return resequencePhotos(restoredPhotos);
    });
  };

  const handleExport = async (useTemplate: boolean) => {
    const activePhotos = photos.filter(p => !p.isDeleted);
    if (activePhotos.length === 0) return;

    setIsExporting(true);
    try {
      if (useTemplate && templateFile) {
        const buffer = await templateFile.arrayBuffer();
        await generateWordFromTemplate(buffer, photos);
      } else {
        await generateWordDocument(photos);
      }
    } catch (error) {
      console.error("Export failed:", error);
      alert("Failed to export Word document. " + (error as Error).message);
    } finally {
      setIsExporting(false);
    }
  };

  // Step 1: User clicks button -> Activates Selection Mode
  const initiateMapCapture = (format: 'A4' | 'A3', orientation: 'portrait' | 'landscape') => {
      setPendingExportConfig({ format, orientation });
      setIsSelectingArea(true);
      // We rely on parent/MapViewer to re-render with selection enabled
      // The parent App passes these props down to MapViewer, but here we just need to signal the state.
      // Wait, PhotoSidebar and MapViewer are siblings in App.tsx. 
      // We need to lift this state up OR make PhotoSidebar control MapViewer via a callback?
      // Actually, MapViewer is a sibling.
      // We need to modify App.tsx to share this state or use a Context.
      // However, to strictly follow "modifying PhotoSidebar.tsx" instructions without changing App.tsx repeatedly:
      // We can't change App.tsx state from here easily without a prop. 
      // BUT, looking at App.tsx provided, PhotoSidebar doesn't have a 'setIsSelectingArea' prop.
      // The instruction is "User asks to change app". I CAN change App.tsx.
      // I will update App.tsx to hold 'isSelectionMode' and pass it down.
  };
  
  // NOTE: I will update App.tsx to pass isSelectionMode and setSelectionMode.
  // For now, let's assume I will inject the handlers. 
  // Let's modify the Props interface above implicitly via the changes below.
  
  // Actually, I can render MapViewer controls here, but MapViewer is rendered in App.
  // Let's update App.tsx first to support this flow. 
  // Wait, I can only output changes to files.
  // I will update PhotoSidebar to accept a callback 'onToggleSelectionMode' and 'onSelectionComplete' 
  // isn't handled here, it's handled by MapViewer which is a sibling.
  
  // Correction: The most robust way is to update App.tsx to manage the coordination between Sidebar (Trigger) and Map (Action).
  // But wait, the MapViewer is passed `containerRef`. PhotoSidebar also receives `mapContainerRef`.
  // PhotoSidebar was previously doing the capture logic itself using that ref!
  // My previous implementation of `handleMapOverlayExport` did logic IN PhotoSidebar using the ref.
  // With the new "User Drags Area" requirement, the interaction needs to happen ON the map surface (MapViewer).
  // So MapViewer MUST handle the drag UI.
  // So App.tsx needs to coordinate.

  // Placeholder for handleMapOverlayExport (Legacy direct capture) - replaced by selection flow
  // We keep the buttons but change their action.

  // Drag Handlers
  const handleDragStart = (e: React.DragEvent<HTMLDivElement>, id: string) => {
    if ((e.target as HTMLElement).closest('button')) {
      e.preventDefault();
      return;
    }
    setDraggedId(id);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) return;

    setPhotos(prev => {
      const newList = [...prev];
      const oldIndex = newList.findIndex(p => p.id === draggedId);
      const newIndex = newList.findIndex(p => p.id === targetId);

      if (oldIndex === -1 || newIndex === -1) return prev;

      const [movedItem] = newList.splice(oldIndex, 1);
      newList.splice(newIndex, 0, movedItem);

      return resequencePhotos(newList);
    });
    setDraggedId(null);
  };

  const selectedPhoto = photos.find(p => p.id === selectedPhotoId);
  const activePhotosCount = photos.filter(p => !p.isDeleted).length;

  return (
    <div className="flex flex-col h-full bg-white border-l border-gray-200 shadow-xl w-full md:w-96 z-10 transition-all duration-300">
      
      {/* Hidden inputs */}
      <input 
            type="file" 
            ref={fileInputRef}
            onChange={(e) => handleFileUpload(e)}
            multiple
            accept="image/jpeg,image/tiff,image/png,image/webp"
            className="hidden"
      />
      <input 
            type="file" 
            ref={insertInputRef}
            onChange={(e) => handleFileUpload(e, insertAtIndex !== null ? insertAtIndex : undefined)}
            multiple
            accept="image/jpeg,image/tiff,image/png,image/webp"
            className="hidden"
      />

      {/* Header */}
      <div className="p-4 border-b border-gray-100 bg-gray-50 flex justify-between items-center shrink-0">
        <a 
          href="https://www.map.gov.hk/gm/" 
          target="_blank" 
          rel="noopener noreferrer" 
          className="text-lg font-bold text-gray-800 flex items-center gap-2 hover:text-indigo-600 transition-colors truncate"
          title="Go to https://www.map.gov.hk/gm/"
        >
          <LucideMapPin className="text-indigo-600 shrink-0" />
          <span className="truncate">https://www.map.gov.hk/gm/</span>
        </a>
      </div>

      {/* Upload Area */}
      <div className="p-4 shrink-0 space-y-4 border-b border-gray-100 max-h-[50vh] overflow-y-auto">
        {/* Main Upload Button */}
        <div 
          onClick={() => !isProcessing && fileInputRef.current?.click()}
          className={`
            border-2 border-dashed rounded-xl p-4 flex flex-col items-center justify-center 
            transition-colors group relative overflow-hidden
            ${isProcessing 
              ? 'border-indigo-100 bg-indigo-50 cursor-wait' 
              : 'border-indigo-200 cursor-pointer hover:bg-indigo-50 hover:border-indigo-400'
            }
          `}
        >
          {isProcessing ? (
             <div className="flex flex-col items-center text-indigo-500 animate-pulse">
                <LucideLoader2 size={24} className="animate-spin mb-2" />
                <span className="text-sm font-medium">Processing...</span>
             </div>
          ) : (
            <>
              <div className="bg-indigo-100 p-2 rounded-full mb-2 group-hover:scale-110 transition-transform">
                <LucideUpload className="text-indigo-600" size={20} />
              </div>
              <p className="text-sm font-medium text-gray-600">Upload Photos</p>
            </>
          )}
        </div>

        {/* Template Upload & Export */}
        {activePhotosCount > 0 && (
          <div className="space-y-4">
            <div className="flex flex-col gap-2">
              {!templateFile ? (
                 <button 
                   onClick={() => templateInputRef.current?.click()}
                   className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-sm bg-gray-100 text-gray-600 hover:bg-gray-200 border border-gray-200 transition-colors"
                 >
                   <LucideFileUp size={16} />
                   Import Word Template
                 </button>
              ) : (
                <div className="flex items-center justify-between bg-green-50 px-3 py-2 rounded-lg border border-green-100 text-sm">
                   <span className="truncate text-green-700 font-medium max-w-[150px]">{templateFile.name}</span>
                   <button onClick={() => setTemplateFile(null)} className="text-red-500 hover:text-red-700">
                     <LucideX size={16} />
                   </button>
                </div>
              )}
              <input 
                type="file" 
                ref={templateInputRef}
                onChange={handleTemplateUpload}
                accept=".docx"
                className="hidden"
              />
            </div>

            <div className="grid grid-cols-1 gap-2">
               {templateFile ? (
                 <button
                    onClick={() => handleExport(true)}
                    disabled={isExporting}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-md transition-colors"
                  >
                    {isExporting ? <LucideLoader2 size={16} className="animate-spin" /> : <LucideFileText size={16} />}
                    Export with Template
                  </button>
               ) : (
                  <button
                    onClick={() => handleExport(false)}
                    disabled={isExporting}
                    className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-sm font-semibold bg-gray-800 text-white hover:bg-gray-900 shadow-md transition-colors"
                  >
                    {isExporting ? <LucideLoader2 size={16} className="animate-spin" /> : <LucideFileText size={16} />}
                    Export Standard Doc
                  </button>
               )}
            </div>
            
            {/* Extract Map & Layers Buttons */}
            <div className="space-y-2 border-t pt-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-gray-600 uppercase mb-1">
                     <LucideCrop size={14} />
                     <p>extract the photo direction layer of the capscreen</p>
                </div>
                
                {/* Propagated PROPS for selection mode will be used here. 
                    Since we can't see the passed props in this file content update, 
                    we assume the parent App passes onToggleSelection logic 
                    OR we trigger a custom event. 
                    To be safe and clean, I'll dispatch a custom event on the window object 
                    that App.tsx listens to, OR relies on the fact that I'm also updating App.tsx 
                    to pass these props down.
                */}
                
                <div className="grid grid-cols-2 gap-2">
                    {[
                        { l: 'A4 Portrait', f: 'A4', o: 'portrait' },
                        { l: 'A4 Landscape', f: 'A4', o: 'landscape' },
                        { l: 'A3 Portrait', f: 'A3', o: 'portrait' },
                        { l: 'A3 Landscape', f: 'A3', o: 'landscape' },
                    ].map((btn) => (
                        <button
                            key={btn.l}
                            onClick={() => {
                                // Dispatch event to App to enable selection mode with this config
                                window.dispatchEvent(new CustomEvent('init-map-selection', { 
                                    detail: { format: btn.f, orientation: btn.o } 
                                }));
                            }}
                            disabled={isExporting}
                            className="flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-indigo-50 text-indigo-700 text-xs border border-indigo-100 hover:bg-indigo-100 transition-colors"
                        >
                            <LucideImage size={12}/> {btn.l}
                        </button>
                    ))}
                </div>
            </div>

          </div>
        )}
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 pt-4 space-y-4">
        {selectedPhoto && !selectedPhoto.isDeleted ? (
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm animate-fade-in">
             <div className="relative h-48 bg-gray-100">
                <img src={selectedPhoto.previewUrl} alt={selectedPhoto.name} className="w-full h-full object-cover" />
                <button 
                  onClick={() => onSelectPhoto(null)}
                  className="absolute top-2 left-2 bg-black/50 hover:bg-black/70 text-white px-3 py-1.5 rounded-md text-xs backdrop-blur-sm flex items-center gap-1 transition-colors"
                >
                  ← Back
                </button>
             </div>
             
             <div className="p-4">
                <div className="flex items-center gap-2 mb-2 group/edit">
                    <input 
                      value={selectedPhoto.name}
                      onChange={(e) => handleNameChange(selectedPhoto.id, e.target.value)}
                      className="font-bold text-gray-800 text-lg w-full bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none hover:border-gray-200 transition-colors py-0.5"
                    />
                    <LucidePen size={14} className="text-gray-400 opacity-0 group-hover/edit:opacity-100 transition-opacity" />
                </div>
                
                <div className="space-y-2 mb-4">
                    {/* WGS84 */}
                    {selectedPhoto.coordinates ? (
                      <div className="flex items-center gap-2 text-xs text-green-700 bg-green-50 border border-green-100 px-3 py-1.5 rounded-full w-fit">
                        <LucideMapPin size={12} />
                        <span className="font-mono">
                          {selectedPhoto.coordinates.latitude.toFixed(6)}, {selectedPhoto.coordinates.longitude.toFixed(6)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-red-600 bg-red-50 border border-red-100 px-3 py-1.5 rounded-full w-fit">
                        <LucideMapPin size={12} />
                        <span>No GPS Data</span>
                      </div>
                    )}

                    {/* HK1980 */}
                    {selectedPhoto.coordinates?.hk80 && (
                      <div className="flex items-center gap-2 text-xs text-indigo-700 bg-indigo-50 border border-indigo-100 px-3 py-1.5 rounded-full w-fit">
                        <LucideLocateFixed size={12} />
                        <span className="font-mono">
                          HK80: N {selectedPhoto.coordinates.hk80.northing} E {selectedPhoto.coordinates.hk80.easting}
                        </span>
                      </div>
                    )}
                </div>

                <div className="mt-4 border-t pt-4">
                  {selectedPhoto.aiAnalysis ? (
                    <div className="bg-gradient-to-br from-indigo-50 to-white p-4 rounded-xl border border-indigo-100 shadow-sm">
                      <div className="flex items-center gap-2 mb-3 text-indigo-700 font-bold text-sm">
                        <LucideSparkles size={16} />
                        <span>Location Insight</span>
                      </div>
                      <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                        {selectedPhoto.aiAnalysis}
                      </p>
                    </div>
                  ) : (
                    <button
                      onClick={() => handleAnalyze(selectedPhoto)}
                      disabled={!selectedPhoto.coordinates || selectedPhoto.isAnalyzing}
                      className={`w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold transition-all
                        ${!selectedPhoto.coordinates 
                          ? 'bg-gray-100 text-gray-400 cursor-not-allowed border border-gray-200' 
                          : selectedPhoto.isAnalyzing
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 cursor-wait'
                            : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-md hover:shadow-lg active:scale-95'
                        }
                      `}
                    >
                      {selectedPhoto.isAnalyzing ? (
                        <>
                          <div className="animate-spin h-4 w-4 border-2 border-indigo-700 border-t-transparent rounded-full"></div>
                          Analyzing...
                        </>
                      ) : (
                        <>
                          <LucideSparkles size={18} />
                          Analyze Location
                        </>
                      )}
                    </button>
                  )}
                </div>
             </div>
          </div>
        ) : (
          <div className="space-y-0">
             <div className="flex items-center justify-between mb-2">
               <div className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                  List
               </div>
               <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                 {activePhotosCount} Active
               </span>
             </div>
             
             {photos.map((photo, index) => {
               if (photo.isDeleted) {
                 return (
                   <div 
                      key={photo.id} 
                      className={`mb-2 transition-all duration-200 ${draggedId === photo.id ? 'opacity-30' : ''}`}
                      draggable
                      onDragStart={(e) => handleDragStart(e, photo.id)}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, photo.id)}
                   >
                    <div className="flex gap-3 p-2.5 rounded-xl bg-gray-50 border border-gray-100 items-center opacity-75">
                        <LucideGripVertical className="text-gray-300 cursor-grab active:cursor-grabbing shrink-0" size={20} />
                        <div className="relative w-16 h-16 rounded-lg overflow-hidden bg-gray-200 shrink-0 opacity-50 grayscale">
                            <img src={photo.previewUrl} className="w-full h-full object-cover" alt="thumb" />
                        </div>
                        
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-gray-500 truncate italic">Deleted photo</p>
                            <p className="text-xs text-gray-400 mt-1">Original: {photo.originalName}</p>
                        </div>
                        <button 
                            onClick={(e) => handleRestore(photo.id, e)}
                            className="p-2 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all flex flex-col items-center gap-1 text-[10px]"
                        >
                            <LucideUndo size={16} />
                            Restore
                        </button>
                    </div>
                   </div>
                 );
               }

               return (
                 <div 
                    key={photo.id} 
                    className={`relative group/item mb-2 transition-all duration-200 ${draggedId === photo.id ? 'opacity-30' : ''}`}
                    draggable
                    onDragStart={(e) => handleDragStart(e, photo.id)}
                    onDragOver={handleDragOver}
                    onDrop={(e) => handleDrop(e, photo.id)}
                 >
                     <div 
                        onClick={() => onSelectPhoto(photo.id)}
                        className="flex gap-3 p-2.5 rounded-xl bg-white border border-gray-100 hover:border-indigo-200 hover:shadow-md cursor-pointer transition-all items-center"
                     >
                        <LucideGripVertical className="text-gray-300 cursor-grab active:cursor-grabbing shrink-0" size={20} />
                        <div className="relative w-16 h-16 rounded-lg overflow-hidden bg-gray-200 shrink-0 border border-gray-100">
                          <img src={photo.previewUrl} className="w-full h-full object-cover" alt="thumb" />
                          <div className="absolute top-0 left-0 bg-indigo-600 text-white text-[10px] px-1.5 py-0.5 rounded-br-md font-bold">
                            #{photo.sequenceNumber}
                          </div>
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-700 truncate">{photo.name}</p>
                          <div className="flex flex-col gap-0.5 mt-1">
                             <p className="text-[10px] text-gray-500 flex items-center gap-1">
                               <LucideMapPin size={10} />
                               {photo.coordinates 
                                 ? `${photo.coordinates.latitude.toFixed(4)}, ${photo.coordinates.longitude.toFixed(4)}`
                                 : "No GPS"
                               }
                             </p>
                             {photo.coordinates?.hk80 && (
                               <p className="text-[10px] text-indigo-600 flex items-center gap-1">
                                 <LucideLocateFixed size={10} />
                                 N{photo.coordinates.hk80.northing} E{photo.coordinates.hk80.easting}
                               </p>
                             )}
                          </div>
                        </div>
                        <button 
                          onClick={(e) => handleDelete(photo.id, e)}
                          className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg opacity-0 group-hover/item:opacity-100 transition-all"
                        >
                          <LucideTrash2 size={16} />
                        </button>
                     </div>

                     {/* Insertion Point */}
                     <div className="h-4 -mb-2 -mt-2 opacity-0 group-hover/item:opacity-100 transition-opacity flex items-center justify-center z-20 relative">
                        <button
                           onClick={() => triggerInsert(index + 1)}
                           className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-full p-1 shadow-lg transform hover:scale-110 transition-transform"
                           title="Insert Photo Here"
                        >
                           <LucidePlusCircle size={16} />
                        </button>
                     </div>
                 </div>
               );
             })}
          </div>
        )}
      </div>
    </div>
  );
};

export default PhotoSidebar;