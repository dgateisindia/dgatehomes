import React, { useState, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Image as ImageIcon,
  Video as VideoIcon,
  Play,
  Clock,
} from 'lucide-react';
import { NEUTRAL_PROPERTY_PLACEHOLDER, handlePropertyImageError, optimizedPropertyImage } from '../../utils/propertyImages';

function formatDuration(seconds) {
  if (seconds == null || isNaN(seconds)) return null;
  const total = Math.round(Number(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function PropertyGallery({
  images = [],
  videos = [],
  title = 'Luxury Property',
}) {
  const [activeIndex, setActiveIndex] = useState(0);

  // Reset to first item (cover image) whenever property images or videos change
  useEffect(() => {
    setActiveIndex(0);
  }, [images, videos]);

  // Sort images strictly: cover first, then sort_order ASC, then id ASC
  const sortedImages = [...(images || [])]
    .filter((img) => img && img.image_url && typeof img.image_url === 'string')
    .sort((a, b) => {
      const aCover = a.is_cover ? 1 : 0;
      const bCover = b.is_cover ? 1 : 0;
      if (aCover !== bCover) return bCover - aCover;
      const aSort = Number(a.sort_order ?? 0);
      const bSort = Number(b.sort_order ?? 0);
      if (aSort !== bSort) return aSort - bSort;
      return Number(a.id ?? 0) - Number(b.id ?? 0);
    });

  // Combine sorted images and videos into unified mediaItems
  const mediaItems = [];

  // Add images
  sortedImages.forEach((img, idx) => {
    mediaItems.push({
      type: 'image',
      id: img.id || `img-${idx}`,
      url: optimizedPropertyImage(img.image_url, 1920),
      thumbnailUrl: optimizedPropertyImage(img.image_url, 320),
      caption: img.caption,
      altText: img.alt_text,
      isCover: Boolean(img.is_cover),
    });
  });

  // Add videos
  (videos || []).forEach((vid, idx) => {
    mediaItems.push({
      type: 'video',
      id: vid.id || `vid-${idx}`,
      url: vid.video_url,
      thumbnailUrl: vid.thumbnail_url || NEUTRAL_PROPERTY_PLACEHOLDER,
      title: vid.title || `Video Tour #${idx + 1}`,
      duration: vid.duration_seconds,
      format: vid.format,
    });
  });

  // Neutral placeholder if no valid uploaded media exists
  const galleryItems =
    mediaItems.length > 0
      ? mediaItems
      : [
          {
            type: 'image',
            id: 'placeholder-1',
            url: NEUTRAL_PROPERTY_PLACEHOLDER,
            thumbnailUrl: NEUTRAL_PROPERTY_PLACEHOLDER,
            caption: title || 'Property Preview',
            isCover: true,
            isPlaceholder: true,
          },
        ];

  const currentItem = galleryItems[activeIndex] || galleryItems[0];

  const handlePrev = (e) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev > 0 ? prev - 1 : galleryItems.length - 1));
  };

  const handleNext = (e) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev < galleryItems.length - 1 ? prev + 1 : 0));
  };

  return (
    <div
      style={{
        borderRadius: 'var(--radius-xl)',
        overflow: 'hidden',
        border: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-white)',
        boxShadow: 'var(--shadow-card)',
        marginBottom: '2rem',
      }}
    >
      {/* Large Main Display (Responsive 16:9 Luxury Viewport) */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          paddingTop: '58%', // 16:9.3 luxury landscape aspect ratio
          backgroundColor: '#0a0a0a',
          overflow: 'hidden',
        }}
      >
        {currentItem.type === 'video' ? (
          <video
            key={currentItem.url}
            controls
            playsInline
            preload="none"
            poster={currentItem.thumbnailUrl}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              backgroundColor: '#000000',
            }}
          >
            <source src={currentItem.url} type="video/mp4" />
            Your browser does not support HTML5 video playback.
          </video>
        ) : (
          <img
            key={currentItem.url}
            src={currentItem.url}
            alt={currentItem.caption || currentItem.altText || title}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transition: 'opacity 0.25s ease-in-out',
            }}
            onError={handlePropertyImageError}
          />
        )}

        {/* Gradient shadow for contrast on image overlays */}
        {currentItem.type === 'image' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(0, 0, 0, 0.3) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.4) 100%)',
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Badges on top of Main Display */}
        <div
          style={{
            position: 'absolute',
            top: '1rem',
            left: '1rem',
            display: 'flex',
            gap: '0.5rem',
            zIndex: 2,
            pointerEvents: 'none',
          }}
        >
          {currentItem.type === 'video' ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                backgroundColor: 'var(--color-yellow-primary)',
                color: 'var(--color-black)',
                fontWeight: '800',
                fontSize: '0.75rem',
                padding: '0.25rem 0.65rem',
                borderRadius: 'var(--radius-full)',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              <Play size={12} fill="currentColor" /> {currentItem.title}
            </span>
          ) : (
            <>
              {currentItem.isCover && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    backgroundColor: 'var(--color-yellow-primary)',
                    color: 'var(--color-black)',
                    fontWeight: '800',
                    fontSize: '0.75rem',
                    padding: '0.25rem 0.65rem',
                    borderRadius: 'var(--radius-full)',
                    boxShadow: 'var(--shadow-sm)',
                  }}
                >
                  <Sparkles size={12} /> COVER PHOTO
                </span>
              )}

              {currentItem.caption && (
                <span
                  style={{
                    backgroundColor: 'rgba(10, 10, 10, 0.75)',
                    backdropFilter: 'blur(4px)',
                    color: 'var(--color-white)',
                    fontWeight: '600',
                    fontSize: '0.75rem',
                    padding: '0.25rem 0.65rem',
                    borderRadius: 'var(--radius-full)',
                  }}
                >
                  {currentItem.caption}
                </span>
              )}
            </>
          )}
        </div>

        {/* Media Counter Badge */}
        <div
          style={{
            position: 'absolute',
            bottom: '1rem',
            right: '1rem',
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(4px)',
            color: 'var(--color-white)',
            fontSize: '0.78rem',
            fontWeight: '700',
            padding: '0.3rem 0.75rem',
            borderRadius: 'var(--radius-full)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem',
            zIndex: 2,
            pointerEvents: 'none',
          }}
        >
          {currentItem.type === 'video' ? <VideoIcon size={14} /> : <ImageIcon size={14} />}
          <span>
            {activeIndex + 1} / {galleryItems.length}
          </span>
        </div>

        {/* Previous & Next Arrows (if > 1 media item) */}
        {galleryItems.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous media"
              style={{
                position: 'absolute',
                left: '1rem',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '42px',
                height: '42px',
                borderRadius: '50%',
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                color: 'var(--color-black)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
                zIndex: 3,
                transition: 'all 0.15s',
                cursor: 'pointer',
                border: 'none',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--color-yellow-primary)';
                e.currentTarget.style.transform = 'translateY(-50%) scale(1.05)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.85)';
                e.currentTarget.style.transform = 'translateY(-50%) scale(1)';
              }}
            >
              <ChevronLeft size={22} />
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Next media"
              style={{
                position: 'absolute',
                right: '1rem',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '42px',
                height: '42px',
                borderRadius: '50%',
                backgroundColor: 'rgba(255, 255, 255, 0.85)',
                color: 'var(--color-black)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)',
                zIndex: 3,
                transition: 'all 0.15s',
                cursor: 'pointer',
                border: 'none',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--color-yellow-primary)';
                e.currentTarget.style.transform = 'translateY(-50%) scale(1.05)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.85)';
                e.currentTarget.style.transform = 'translateY(-50%) scale(1)';
              }}
            >
              <ChevronRight size={22} />
            </button>
          </>
        )}
      </div>

      {/* Thumbnail Navigation Bar */}
      {galleryItems.length > 1 && (
        <div
          style={{
            display: 'flex',
            gap: '0.75rem',
            padding: '1rem',
            overflowX: 'auto',
            backgroundColor: 'var(--color-bg-subtle)',
            borderTop: '1px solid var(--color-border)',
          }}
        >
          {galleryItems.map((item, idx) => {
            const isSelected = idx === activeIndex;
            const durationStr = item.type === 'video' ? formatDuration(item.duration) : null;

            return (
              <button
                key={item.id || idx}
                type="button"
                onClick={() => setActiveIndex(idx)}
                aria-label={`View ${item.type === "video" ? "video" : "image"} ${idx + 1}`}
                aria-pressed={isSelected}
                style={{
                  position: 'relative',
                  width: '94px',
                  height: '64px',
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  flexShrink: 0,
                  border: isSelected
                    ? '2.5px solid var(--color-yellow-primary)'
                    : '1px solid var(--color-border)',
                  opacity: isSelected ? 1 : 0.72,
                  transform: isSelected ? 'scale(1.02)' : 'scale(1)',
                  transition: 'all 0.15s',
                  padding: 0,
                  backgroundColor: '#0a0a0a',
                  cursor: 'pointer',
                }}
              >
                <img
                  src={item.thumbnailUrl}
                  loading="lazy"
                  decoding="async"
                  alt={item.caption || item.title || `Media ${idx + 1}`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  onError={handlePropertyImageError}
                />

                {/* Video Play Overlay for Video Thumbnails */}
                {item.type === 'video' && (
                  <>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: 'rgba(0, 0, 0, 0.35)',
                      }}
                    >
                      <div
                        style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--color-yellow-primary)',
                          color: 'var(--color-black)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: '0 2px 4px rgba(0,0,0,0.4)',
                        }}
                      >
                        <Play size={12} fill="currentColor" style={{ marginLeft: '1px' }} />
                      </div>
                    </div>

                    {durationStr && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '3px',
                          right: '4px',
                          backgroundColor: 'rgba(0, 0, 0, 0.8)',
                          color: '#ffffff',
                          fontSize: '0.65rem',
                          fontWeight: '700',
                          padding: '1px 4px',
                          borderRadius: '3px',
                        }}
                      >
                        {durationStr}
                      </div>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
