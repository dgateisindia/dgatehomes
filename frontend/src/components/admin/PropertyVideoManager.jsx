import { useAdminMutationGuard } from '../../hooks/useAdminMutationGuard.js';
import { createVideoRetryScope, createVideoUploadRetry } from '../../utils/videoUploadRetry.js';
import { captureMutationSession } from '../../utils/adminSessionRecovery.js';
import { validateMediaFile, requireSavedMedia, validateSignedVideo } from '../../utils/mediaValidation';
import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@clerk/clerk-react';
import {
  Video as VideoIcon,
  UploadCloud,
  Play,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Clock,
  HardDrive,
  Edit3,
  Check,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  getSignedVideoUploadParams,
  savePropertyVideoMetadata,
  updatePropertyVideoTitle,
  reorderPropertyVideos,
  deletePropertyVideo,
} from '../../services/adminPropertyService';

const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const ALLOWED_EXTENSIONS = ['.mp4', '.mov', '.webm'];
const MAX_VIDEO_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_VIDEOS_PER_PROPERTY = 3;

function formatDuration(seconds) {
  if (seconds == null || isNaN(seconds)) return '0:00';
  const total = Math.round(Number(seconds));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatBytes(bytes) {
  if (bytes == null || isNaN(bytes)) return '0 MB';
  const mb = Number(bytes) / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export default function PropertyVideoManager({
  propertyId,
  initialVideos = [],
  onVideosChange,
}) {
  const { getToken } = useAuth();
  const guardAdminMutation = useAdminMutationGuard();
  const fileInputRef = useRef(null);
  const uploadLockRef = useRef(false);
  const activePropertyRef = useRef(propertyId);
  const mountedRef = useRef(true);

  activePropertyRef.current = propertyId;

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const [videos, setVideos] = useState(initialVideos || []);
  const [isDragging, setIsDragging] = useState(false);

  // Uploading state
  const [uploadQueue, setUploadQueue] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0); // 0 to 100
  const [currentUploadingFile, setCurrentUploadingFile] = useState(null);

  // Video title editing
  const [editingVideoId, setEditingVideoId] = useState(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);

  // Actions loading
  const [reordering, setReordering] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  // Alerts
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  useEffect(() => {
    setVideos(initialVideos || []);
  }, [initialVideos]);

  const syncVideos = (updatedList, message = null) => {
    setVideos(updatedList);
    if (onVideosChange) {
      onVideosChange(updatedList);
    }
    if (message) {
      setSuccessMessage(message);
    }
  };

  // Direct signed upload to Cloudinary via XHR to support real-time progress
  const uploadVideoDirectToCloudinary = (file, signParams, onProgress) => {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const url = `https://api.cloudinary.com/v1_1/${signParams.cloudName}/video/upload`;

      xhr.open('POST', url, true);

      xhr.timeout = 180000;

      xhr.ontimeout = () => {
        reject(new Error('Video upload timed out. Check saved videos before retrying.'));
      };

      xhr.onabort = () => {
        reject(new Error('Video upload interrupted.'));
      };

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const percent = Math.round((e.loaded / e.total) * 100);
          onProgress(percent);
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const res = JSON.parse(xhr.responseText);
            if (
              !res ||
              res.public_id !== formData.get('public_id') ||
              res.resource_type !== 'video'
            ) {
              reject(new Error('Unexpected Cloudinary video identity.'));
              return;
            }

            resolve(res);
          } catch (err) {
            reject(new Error('Invalid JSON response from Cloudinary'));
          }
        } else {
          try {
            const errRes = JSON.parse(xhr.responseText);
            reject(new Error(errRes.error?.message || `Cloudinary upload failed (status ${xhr.status})`));
          } catch {
            reject(new Error(`Cloudinary upload failed (status ${xhr.status})`));
          }
        }
      };

      xhr.onerror = () => {
        reject(new Error('Network error during video upload to Cloudinary'));
      };

      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', signParams.apiKey);
      formData.append('timestamp', signParams.timestamp);
      formData.append('signature', signParams.signature);
      formData.append('public_id', signParams.publicId);
      formData.append('asset_folder', signParams.assetFolder);
      formData.append('overwrite', 'false');

      xhr.send(formData);
    });
  };

  const createRetryLifecycle = async token => {
    const session = captureMutationSession({
      Authorization: 'Bearer ' + token
    });

    const operationPropertyId = propertyId;

    if (!session) {
      throw new Error('An authorized administrator session is required.');
    }

    const scope = await createVideoRetryScope(
      session,
      operationPropertyId
    );

    return createVideoUploadRetry({
      storage: globalThis.sessionStorage,
      scope,

      isCurrent: () =>
        session.isCurrent() &&
        mountedRef.current &&
        String(activePropertyRef.current) ===
          String(operationPropertyId),

      reserve: () =>
        getSignedVideoUploadParams(
          token,
          operationPropertyId
        ),

      validateReservation: (file, response) => {
        if (
          response?.success !== true ||
          !response?.data?.uploadToken ||
          !response?.data?.publicId
        ) {
          throw new Error('Video upload authorization failed.');
        }

        validateSignedVideo(file, response.data);

        return response.data;
      },

      upload: uploadVideoDirectToCloudinary,

      attach: pending =>
        savePropertyVideoMetadata(
          token,
          operationPropertyId,
          pending
        ),

      validateReceipt: response =>
        requireSavedMedia(response, 'videos')
    });
  };

  const handleRetryPendingVideoAttachment = guardAdminMutation(async () => {
    if (
      uploadLockRef.current ||
      isUploading ||
      reordering ||
      savingTitle ||
      deletingId !== null
    ) {
      return;
    }

    uploadLockRef.current = true;

    setIsUploading(true);
    setCurrentUploadingFile('Retrying database attachment...');
    setUploadProgress(100);
    setError(null);
    setSuccessMessage(null);

    try {
      const token = await getToken();
      const retry = await createRetryLifecycle(token);

      const updatedVideos = await retry.retryAttachment();

      if (mountedRef.current) {
        syncVideos(
          updatedVideos,
          'Pending video attachment recovered successfully.'
        );
      }

    } catch (error) {
      if (mountedRef.current) {
        setError(
          error.message ||
          'Pending attachment could not be recovered.'
        );
      }

    } finally {
      uploadLockRef.current = false;

      if (mountedRef.current) {
        setIsUploading(false);
        setUploadProgress(0);
        setCurrentUploadingFile(null);
      }
    }
  });

  // Process incoming files from file picker or drag-drop
  const handleSelectFiles = guardAdminMutation(async (fileList) => {
    if (uploadLockRef.current || isUploading || reordering || savingTitle || deletingId !== null) return;
    setError(null);
    setSuccessMessage(null);

    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    if (videos.length + incoming.length > MAX_VIDEOS_PER_PROPERTY) {
      setError(
        `Property can have at most ${MAX_VIDEOS_PER_PROPERTY} videos. Currently has ${videos.length}.`
      );
      return;
    }

    try {
      incoming.forEach(file => {
        validateMediaFile(file, 'video', MAX_VIDEO_SIZE_BYTES);
      });
    } catch (err) {
      setError(err.message);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      return;
    }

    // Begin sequential upload
    uploadLockRef.current = true;
    setIsUploading(true);
    let currentVideos = [...videos];
    let completedUploads = 0;

    try {
      const token = await getToken();
      const retry = await createRetryLifecycle(token);

      if (retry.hasPending()) {
        throw new Error(
          'An earlier video attachment is pending. Use Retry Pending Video Attachment first.'
        );
      }

      for (let i = 0; i < incoming.length; i++) {
        const file = incoming[i];
        setCurrentUploadingFile(file.name);
        setUploadProgress(0);

        currentVideos = await retry.start(
          file,
          percent => setUploadProgress(percent)
        );

        completedUploads += 1;
        syncVideos(currentVideos);
      }

      syncVideos(currentVideos, `Successfully uploaded ${incoming.length} video(s).`);
    } catch (err) {
      setSuccessMessage(null);

      const detail =
        (err.message || 'Failed to upload video.') +
        ' If an earlier upload is pending, retry its attachment before uploading again.';

      setError(
        completedUploads > 0
          ? completedUploads + ' of ' + incoming.length +
            ' videos confirmed saved. Remaining upload failed: ' + detail
          : detail
      );
    } finally {
      uploadLockRef.current = false;
      setIsUploading(false);
      setUploadProgress(0);
      setCurrentUploadingFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  });

  // Reorder videos (Move Left or Right)
  const handleMove = guardAdminMutation(async (index, direction) => {
    if (isUploading || reordering || savingTitle || deletingId !== null) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= videos.length) return;

    setError(null);
    setSuccessMessage(null);

    const reordered = [...videos];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const orderPayload = reordered.map((item, idx) => ({
      id: item.id,
      sort_order: idx + 1,
    }));

    setVideos(reordered);
    setReordering(true);

    try {
      const token = await getToken();
      const res = await reorderPropertyVideos(token, propertyId, orderPayload);
      syncVideos(requireSavedMedia(res, 'videos'));
    } catch (err) {
      console.error('Reorder error:', err);
      setError(err.message || 'Failed to reorder videos.');
      setVideos(videos); // Rollback
    } finally {
      setReordering(false);
    }
  });

  // Save edited title
  const handleSaveTitle = guardAdminMutation(async (videoId) => {
    if (isUploading || reordering || savingTitle || deletingId !== null) return;
    setError(null);
    setSuccessMessage(null);
    setSavingTitle(true);

    try {
      const token = await getToken();
      const res = await updatePropertyVideoTitle(token, propertyId, videoId, editingTitle);
      syncVideos(requireSavedMedia(res, 'videos'), 'Video title updated successfully.');
      setEditingVideoId(null);
      setEditingTitle('');
    } catch (err) {
      console.error('Update title error:', err);
      setError(err.message || 'Failed to update video title.');
    } finally {
      setSavingTitle(false);
    }
  });

  // Delete video
  const handleDeleteVideo = guardAdminMutation(async (videoId) => {
    if (isUploading || reordering || savingTitle || deletingId !== null) return;
    setError(null);
    setSuccessMessage(null);
    setDeletingId(videoId);

    try {
      const token = await getToken();
      const res = await deletePropertyVideo(token, propertyId, videoId);
      syncVideos(requireSavedMedia(res, 'videos'), 'Video removed from the property. Asset cleanup is scheduled.');
      setConfirmDeleteId(null);
    } catch (err) {
      console.error('Delete video error:', err);
      setError(err.message || 'Failed to delete video.');
    } finally {
      setDeletingId(null);
    }
  });

  return (
    <div
      style={{
        backgroundColor: '#ffffff',
        borderRadius: '12px',
        border: '1px solid var(--color-border)',
        padding: '2rem',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
        marginTop: '2rem',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.35rem' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: 'rgba(245, 158, 11, 0.12)',
                color: 'var(--color-brand-amber)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <VideoIcon size={18} />
            </div>
            <h2
              style={{
                fontSize: '1.15rem',
                fontWeight: '800',
                color: 'var(--color-black-heading)',
                margin: 0,
              }}
            >
              8.2 Property Videos &amp; Virtual Tours
            </h2>
          </div>
          <p style={{ color: '#64748b', fontSize: '0.86rem', margin: 0, lineHeight: 1.5 }}>
            Upload high-definition property walkthroughs and drone tours. Maximum{' '}
            <strong>{MAX_VIDEOS_PER_PROPERTY} videos</strong>, up to{' '}
            <strong>50 MB each</strong> (MP4, MOV, WebM).
          </p>
        </div>

        <div
          style={{
            backgroundColor: videos.length >= MAX_VIDEOS_PER_PROPERTY ? '#fee2e2' : '#f1f5f9',
            color: videos.length >= MAX_VIDEOS_PER_PROPERTY ? '#991b1b' : '#334155',
            padding: '0.35rem 0.85rem',
            borderRadius: '9999px',
            fontSize: '0.78rem',
            fontWeight: '700',
          }}
        >
          {videos.length} / {MAX_VIDEOS_PER_PROPERTY} Videos
        </div>
      </div>

      {/* Alert Banners */}
      {error && (
        <div
          style={{
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            color: '#991b1b',
            fontSize: '0.86rem',
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#991b1b' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {successMessage && (
        <div
          style={{
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            color: '#166534',
            fontSize: '0.86rem',
          }}
        >
          <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{successMessage}</span>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#166534' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {!isUploading && (
        <div style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            disabled={
              reordering ||
              savingTitle ||
              deletingId !== null
            }
            onClick={handleRetryPendingVideoAttachment}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.65rem 0.9rem',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              background: '#f8fafc',
              color: '#334155',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            <RefreshCw size={15} />
            Retry Pending Video Attachment
          </button>

          <p style={{
            color: '#64748b',
            fontSize: '0.78rem',
            marginTop: '0.4rem'
          }}>
            Recover an interrupted video attachment without uploading
            the video again.
          </p>
        </div>
      )}

      {/* Upload Dropzone (hidden when limit reached or while uploading) */}
      {videos.length < MAX_VIDEOS_PER_PROPERTY && !isUploading && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (e.dataTransfer.files) {
              handleSelectFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          style={{
            border: isDragging ? '2px dashed var(--color-brand-amber)' : '2px dashed #cbd5e1',
            backgroundColor: isDragging ? '#fffbeb' : '#f8fafc',
            borderRadius: '12px',
            padding: '2.5rem 1.5rem',
            textAlign: 'center',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
            marginBottom: videos.length > 0 ? '2rem' : 0,
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/quicktime,video/webm"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files) {
                handleSelectFiles(e.target.files);
              }
            }}
          />

          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1rem',
              color: 'var(--color-brand-amber)',
              boxShadow: '0 2px 4px rgba(0, 0, 0, 0.05)',
            }}
          >
            <UploadCloud size={24} />
          </div>

          <div
            style={{
              fontSize: '0.98rem',
              fontWeight: '700',
              color: 'var(--color-black-heading)',
              marginBottom: '0.35rem',
            }}
          >
            Click to upload or drag &amp; drop video files
          </div>

          <p style={{ color: '#64748b', fontSize: '0.82rem', margin: 0 }}>
            MP4, MOV, or WebM format • Up to 50 MB per video • Authenticated signed upload
          </p>
        </div>
      )}

      {/* Uploading Progress Indicator */}
      {isUploading && (
        <div
          style={{
            border: '1.5px solid #fef3c7',
            backgroundColor: '#fffbeb',
            borderRadius: '12px',
            padding: '1.75rem',
            marginBottom: '2rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Loader2 size={18} className="animate-spin" style={{ color: 'var(--color-brand-amber)' }} />
              <span style={{ fontSize: '0.9rem', fontWeight: '700', color: '#92400e' }}>
                Uploading video: {currentUploadingFile || 'Processing...'}
              </span>
            </div>
            <span style={{ fontSize: '0.9rem', fontWeight: '800', color: '#92400e' }}>
              {uploadProgress}%
            </span>
          </div>

          {/* Progress track */}
          <div
            style={{
              width: '100%',
              height: '8px',
              backgroundColor: '#fde68a',
              borderRadius: '9999px',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${uploadProgress}%`,
                height: '100%',
                backgroundColor: 'var(--color-brand-amber)',
                transition: 'width 0.2s ease',
              }}
            />
          </div>
          <div style={{ fontSize: '0.78rem', color: '#b45309', marginTop: '0.5rem' }}>
            Streaming directly to Cloudinary with H.264 transcoding...
          </div>
        </div>
      )}

      {/* Videos List Grid */}
      {videos.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.5rem',
          }}
        >
          {videos.map((vid, index) => {
            const isEditing = editingVideoId === vid.id;
            const isDeleting = deletingId === vid.id;

            return (
              <div
                key={vid.id}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  backgroundColor: '#ffffff',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                  boxShadow: '0 2px 4px rgba(0, 0, 0, 0.03)',
                  position: 'relative',
                }}
              >
                {/* Responsive 16:9 Video Player */}
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    paddingTop: '56.25%', // 16:9 aspect ratio
                    backgroundColor: '#000000',
                  }}
                >
                  <video
                    controls
                    playsInline
                    preload="none"
                    poster={vid.thumbnail_url}
                    src={vid.video_url}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      height: '100%',
                      objectFit: 'contain',
                    }}
                  />

                  {/* Order Badge */}
                  <div
                    style={{
                      position: 'absolute',
                      top: '0.75rem',
                      left: '0.75rem',
                      backgroundColor: 'rgba(0, 0, 0, 0.75)',
                      backdropFilter: 'blur(4px)',
                      color: '#ffffff',
                      fontSize: '0.75rem',
                      fontWeight: '800',
                      padding: '0.2rem 0.55rem',
                      borderRadius: '4px',
                      pointerEvents: 'none',
                    }}
                  >
                    #{index + 1}
                  </div>
                </div>

                {/* Content & Metadata */}
                <div style={{ padding: '1rem', flex: 1, display: 'flex', flexDirection: 'column' }}>
                  {/* Title editor */}
                  {isEditing ? (
                    <div style={{ marginBottom: '0.75rem' }}>
                      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: '#475569', marginBottom: '0.25rem' }}>
                        Video Title
                      </label>
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          placeholder="e.g. Master Bedroom & Panoramic Balcony"
                          style={{
                            flex: 1,
                            padding: '0.45rem 0.65rem',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.84rem',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveTitle(vid.id)}
                          disabled={savingTitle}
                          style={{
                            padding: '0.45rem 0.65rem',
                            backgroundColor: 'var(--color-brand-navy)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                          }}
                        >
                          {savingTitle ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingVideoId(null);
                            setEditingTitle('');
                          }}
                          style={{
                            padding: '0.45rem 0.65rem',
                            backgroundColor: '#f1f5f9',
                            color: '#475569',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            cursor: 'pointer',
                          }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        marginBottom: '0.75rem',
                      }}
                    >
                      <h4
                        style={{
                          margin: 0,
                          fontSize: '0.92rem',
                          fontWeight: '800',
                          color: 'var(--color-black-heading)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {vid.title || `Video Tour #${index + 1}`}
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVideoId(vid.id);
                          setEditingTitle(vid.title || '');
                        }}
                        title="Edit video title"
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          color: '#64748b',
                          padding: '0.2rem',
                        }}
                      >
                        <Edit3 size={15} />
                      </button>
                    </div>
                  )}

                  {/* Metadata Chips: Duration, File size */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.85rem',
                      fontSize: '0.78rem',
                      color: '#64748b',
                      marginBottom: '1rem',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                      <Clock size={13} style={{ color: 'var(--color-brand-amber)' }} />
                      {formatDuration(vid.duration_seconds ?? vid.duration)}
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                      <HardDrive size={13} style={{ color: 'var(--color-brand-amber)' }} />
                      {formatBytes(vid.file_size_bytes ?? vid.file_size ?? vid.bytes)}
                    </span>
                    {vid.format && (
                      <span
                        style={{
                          textTransform: 'uppercase',
                          backgroundColor: '#f1f5f9',
                          padding: '0.15rem 0.45rem',
                          borderRadius: '4px',
                          fontSize: '0.7rem',
                          fontWeight: '700',
                        }}
                      >
                        {vid.format}
                      </span>
                    )}
                  </div>

                  {/* Action Buttons: Move Left, Move Right, Delete */}
                  <div
                    style={{
                      marginTop: 'auto',
                      paddingTop: '0.75rem',
                      borderTop: '1px solid #f1f5f9',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                    }}
                  >
                    {/* Reorder Buttons */}
                    <div style={{ display: 'flex', gap: '0.35rem' }}>
                      <button
                        type="button"
                        onClick={() => handleMove(index, -1)}
                        disabled={index === 0 || reordering}
                        title="Move left / earlier in gallery"
                        style={{
                          padding: '0.35rem 0.6rem',
                          backgroundColor: index === 0 ? '#f8fafc' : '#ffffff',
                          color: index === 0 ? '#cbd5e1' : '#334155',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          cursor: index === 0 ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                          fontSize: '0.76rem',
                          fontWeight: '600',
                        }}
                      >
                        <ArrowLeft size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleMove(index, 1)}
                        disabled={index === videos.length - 1 || reordering}
                        title="Move right / later in gallery"
                        style={{
                          padding: '0.35rem 0.6rem',
                          backgroundColor: index === videos.length - 1 ? '#f8fafc' : '#ffffff',
                          color: index === videos.length - 1 ? '#cbd5e1' : '#334155',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          cursor: index === videos.length - 1 ? 'not-allowed' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.2rem',
                          fontSize: '0.76rem',
                          fontWeight: '600',
                        }}
                      >
                        <ArrowRight size={13} />
                      </button>
                    </div>

                    {/* Delete Action with inline confirm */}
                    {confirmDeleteId === vid.id ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <span style={{ fontSize: '0.75rem', color: '#991b1b', fontWeight: '700' }}>
                          Delete?
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteVideo(vid.id)}
                          disabled={isDeleting}
                          style={{
                            padding: '0.35rem 0.65rem',
                            backgroundColor: '#dc2626',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.75rem',
                            fontWeight: '700',
                          }}
                        >
                          {isDeleting ? <Loader2 size={13} className="animate-spin" /> : 'Yes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          style={{
                            padding: '0.35rem 0.5rem',
                            backgroundColor: '#f1f5f9',
                            color: '#334155',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.75rem',
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(vid.id)}
                        title="Delete video"
                        style={{
                          padding: '0.35rem 0.65rem',
                          backgroundColor: '#fff1f2',
                          color: '#e11d48',
                          border: '1px solid #fecdd3',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          fontSize: '0.76rem',
                          fontWeight: '600',
                        }}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
