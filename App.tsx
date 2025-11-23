import React, { useState, useRef, useEffect } from 'react';
import MapViewer from './components/MapViewer';
import PhotoSidebar from './components/PhotoSidebar';
import { PhotoData, MapBounds, MarkerLayout } from './types';
import { LucideMenu, LucideX } from 'lucide-react';
import { generateMapOverlayDoc } from './services/wordService';

function App() {
  const [photos, setPhotos] = useState<PhotoData[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [mapBounds, setMapBounds] = useState<MapBounds | null>(null);
  
  // Selection State
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [pendingExportConfig, setPendingExportConfig] = useState<{ format: 'A4' | 'A3', orientation: 'portrait' | 'landscape' } | null>(null);

  // Circle Visibility State
  const [showCircle, setShowCircle] = useState(true);

  // Ref to the map container DOM element for screenshotting
  const mapContainerRef = useRef<HTMLDivElement>(null);

  // Listen for selection init from Sidebar
  useEffect(() => {
    const handleInitSelection = (e: Event) => {
        const detail = (e as CustomEvent).detail;
        setPendingExportConfig(detail);
        setIsSelectionMode(true);
    };
    window.addEventListener('init-map-selection', handleInitSelection);
    return () => window.removeEventListener('init-map-selection', handleInitSelection);
  }, []);

  const handleSelectionComplete = async (bounds: MapBounds, blob: Blob, layout: MarkerLayout) => {
      setIsSelectionMode(false);
      
      if (pendingExportConfig) {
          const activePhotos = photos.filter(p => !p.isDeleted);
          try {
              await generateMapOverlayDoc(
                  activePhotos, 
                  bounds, 
                  pendingExportConfig.format, 
                  pendingExportConfig.orientation, 
                  blob,
                  layout,
                  showCircle
              );
          } catch (error) {
              console.error("Export Error", error);
              alert("Export Failed: " + (error as Error).message);
          }
      }
      setPendingExportConfig(null);
  };

  return (
    <div className="flex flex-col md:flex-row h-screen w-screen overflow-hidden bg-gray-100">
      
      {/* Mobile Sidebar Toggle */}
      <div className="md:hidden fixed top-4 left-4 z-[500]">
        <button 
          onClick={() => setIsSidebarOpen(!isSidebarOpen)}
          className="bg-white p-2 rounded shadow text-gray-700"
        >
          {isSidebarOpen ? <LucideX size={24}/> : <LucideMenu size={24}/>}
        </button>
      </div>

      {/* Sidebar Container */}
      <div className={`
        fixed md:relative inset-y-0 left-0 z-[450] transform 
        ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'} 
        md:translate-x-0 transition-transform duration-300 ease-in-out
        w-80 md:w-96 flex-shrink-0 h-full
      `}>
        <PhotoSidebar 
          photos={photos} 
          setPhotos={setPhotos} 
          selectedPhotoId={selectedPhotoId} 
          onSelectPhoto={setSelectedPhotoId}
          mapBounds={mapBounds}
          mapContainerRef={mapContainerRef}
        />
      </div>

      {/* Main Map Area */}
      <div className="flex-1 relative h-full w-full">
        <MapViewer 
          photos={photos} 
          selectedPhotoId={selectedPhotoId} 
          onSelectPhoto={(id) => {
            setSelectedPhotoId(id);
            if (window.innerWidth < 768) {
               setIsSidebarOpen(true);
            }
          }}
          onBoundsChange={setMapBounds}
          containerRef={mapContainerRef}
          isSelectionMode={isSelectionMode}
          onSelectionComplete={handleSelectionComplete}
          showCircle={showCircle}
          onToggleCircle={() => setShowCircle(!showCircle)}
        />
        
        {/* Helper overlay if no photos */}
        {photos.length === 0 && (
           <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 pointer-events-none z-[400] text-center bg-white/80 backdrop-blur-md p-6 rounded-2xl shadow-xl border border-white/50">
              <h1 className="text-2xl font-bold text-gray-800 mb-2">Welcome to GeoInfo Map</h1>
              <p className="text-gray-600">Upload photos with GPS data to get started.</p>
           </div>
        )}
      </div>
    </div>
  );
}

export default App;