import { prepareImageUploadMutation } from '../utils/adminMutationKeys.js';
import { requireSavedMedia } from '../utils/mediaValidation.js';
import { captureSessionRecovery } from '../utils/adminSessionRecovery.js';
import { fetchWithApiTimeout } from './apiTransport.js';
import { API_BASE_URL } from '../config/api.js';

/**
 * Helper to execute authenticated admin API requests.
 */
async function adminRequest(endpoint, token, options = {}) {
  if (!token) {
    throw new Error('Authentication token is required.');
  }

  const response = await fetchWithApiTimeout(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || `Request failed with status ${response.status}`);
    error.status = response.status;
    error.success = false;
    throw error;
  }

  return data;
}

/**
 * GET /api/admin/properties
 */
export async function getAdminProperties(token, params = {}) {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      searchParams.set(key, String(value).trim());
    }
  });

  const queryString = searchParams.toString();
  const url = `/admin/properties${queryString ? `?${queryString}` : ''}`;
  return adminRequest(url, token, { method: 'GET' });
}

/**
 * GET /api/admin/properties/:id
 */
export async function getAdminPropertyById(token, id) {
  const res = await adminRequest(`/admin/properties/${id}`, token, { method: 'GET' });
  return res.data;
}

/**
 * POST /api/admin/properties
 */
export async function createAdminProperty(token, payload) {
  return adminRequest('/admin/properties', token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * PUT /api/admin/properties/:id
 */
export async function updateAdminProperty(token, id, payload) {
  return adminRequest(`/admin/properties/${id}`, token, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

/**
 * PATCH /api/admin/properties/:id/status
 */
export async function updateAdminPropertyStatus(token, id, status, reason = null, rowVersion) {
  return adminRequest(`/admin/properties/${id}/status`, token, {
    method: 'PATCH',
    body: JSON.stringify({ status, reason, row_version: rowVersion }),
  });
}

/**
 * GET /api/admin/tags
 */
export async function getAdminTags(token) {
  const res = await adminRequest('/admin/tags?is_active=true', token, { method: 'GET' });
  if (!Array.isArray(res.data)) throw new Error('Invalid tags selector response.');
  return res.data;
}

/**
 * GET /api/admin/projects
 */
export async function getAdminProjects(token) {
  const res = await adminRequest('/admin/projects?selector=true', token, { method: 'GET' });
  if (!Array.isArray(res.data)) throw new Error('Invalid projects selector response.');
  return res.data;
}

/**
 * POST /api/admin/properties/:propertyId/images
 * Multipart form upload for one or more property images with real-time XHR progress.
 */
export async function uploadPropertyImages(
  token,
  propertyId,
  formData,
  onProgress
) {
  if (!token) {
    throw new Error('Authentication token is required.');
  }

  const url =
    API_BASE_URL +
    '/admin/properties/' +
    encodeURIComponent(String(propertyId)) +
    '/images';

  const headers = {
    Authorization: 'Bearer ' + token
  };

  const notifySessionRecovery = captureSessionRecovery(
    url,
    headers
  );

  const mutation = await prepareImageUploadMutation(
    url,
    headers,
    formData,
    API_BASE_URL
  );

  try {
    if (!mutation.isCurrent()) {
      throw new Error('Administrator session changed.');
    }

    return await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();

      xhr.open('POST', url);
      xhr.timeout = 180000;

      xhr.setRequestHeader(
        'Authorization',
        mutation.headers.get('Authorization')
      );

      xhr.setRequestHeader(
        'Idempotency-Key',
        mutation.headers.get('Idempotency-Key')
      );

      if (xhr.upload && typeof onProgress === 'function') {
        xhr.upload.onprogress = event => {
          if (
            mutation.isCurrent() &&
            event.lengthComputable &&
            event.total > 0
          ) {
            const percent = Math.min(
              100,
              Math.round((event.loaded / event.total) * 100)
            );

            onProgress(percent);
          }
        };
      }

      xhr.onload = () => {
        try {
          let data;

          try {
            data = JSON.parse(xhr.responseText);
          } catch {
            data = null;
          }

          if (xhr.status < 200 || xhr.status >= 300) {
            notifySessionRecovery(xhr.status);

            const error = new Error(
              data?.message ||
              'Image upload failed with status ' + xhr.status
            );

            error.status = xhr.status;
            error.success = false;

            reject(error);
            return;
          }

          if (!mutation.isCurrent()) {
            throw new Error(
              'Administrator session changed. Refresh the media list.'
            );
          }

          // A successful status alone does not confirm persistence.
          const images = requireSavedMedia(data, 'images');

          if (!Array.isArray(images) || images.length === 0) {
            throw new Error(
              'Image upload completion could not be confirmed.'
            );
          }

          mutation.confirm();

          resolve(data);

        } catch (error) {
          reject(error);
        }
      };

      xhr.onerror = () => {
        reject(new Error(
          'Network error during image upload. Retry the same batch or refresh the media list.'
        ));
      };

      xhr.ontimeout = () => {
        const error = new Error(
          'Image upload timed out. Refresh the media list before retrying.'
        );

        error.name = 'TimeoutError';
        error.code = 'API_TIMEOUT';

        reject(error);
      };

      xhr.onabort = () => {
        const error = new Error(
          'Image upload was cancelled.'
        );

        error.name = 'AbortError';
        error.code = 'API_CANCELLED';

        reject(error);
      };

      if (!mutation.isCurrent()) {
        reject(new Error('Administrator session changed.'));
        return;
      }

      // Browser generates the multipart content-type boundary.
      xhr.send(mutation.formData);
    });

  } finally {
    // Uncertain failures retain the stored mutation key.
    mutation.release();
  }
}


/**
 * PATCH /api/admin/properties/:propertyId/images/:imageId
 * Update image metadata (caption, alt_text) only.
 */
export async function updatePropertyImageMetadata(token, propertyId, imageId, payload) {
  return adminRequest(`/admin/properties/${propertyId}/images/${imageId}`, token, {
    method: 'PATCH',
    body: JSON.stringify({
      caption: payload.caption,
      alt_text: payload.alt_text,
    }),
  });
}

/**
 * PATCH /api/admin/properties/:propertyId/images/reorder
 * Reorder property images atomically.
 * @param {Array<{id: number, sort_order: number}>} imagesOrder
 */
export async function reorderPropertyImages(token, propertyId, imagesOrder) {
  return adminRequest(`/admin/properties/${propertyId}/images/reorder`, token, {
    method: 'PATCH',
    body: JSON.stringify({ images: imagesOrder }),
  });
}

/**
 * PATCH /api/admin/properties/:propertyId/images/:imageId/cover
 * Set a single image as cover for the property.
 */
export async function setPropertyCoverImage(token, propertyId, imageId) {
  return adminRequest(`/admin/properties/${propertyId}/images/${imageId}/cover`, token, {
    method: 'PATCH',
  });
}

/**
 * DELETE /api/admin/properties/:propertyId/images/:imageId
 * Delete a property image from Cloudinary and MySQL.
 */
export async function deletePropertyImage(token, propertyId, imageId) {
  return adminRequest(`/admin/properties/${propertyId}/images/${imageId}`, token, {
    method: 'DELETE',
  });
}

/**
 * POST /api/admin/properties/:propertyId/videos/sign-upload
 * Get signed direct upload parameters for Cloudinary video upload.
 */
export async function getSignedVideoUploadParams(token, propertyId) {
  return adminRequest(`/admin/properties/${propertyId}/videos/sign-upload`, token, {
    method: 'POST',
  });
}

/**
 * POST /api/admin/properties/:propertyId/videos
 * Persist newly uploaded Cloudinary video metadata.
 */
export async function savePropertyVideoMetadata(token, propertyId, payload) {
  return adminRequest(`/admin/properties/${propertyId}/videos`, token, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

/**
 * GET /api/admin/properties/:propertyId/videos
 * List all videos for a property.
 */
export async function getPropertyVideos(token, propertyId) {
  return adminRequest(`/admin/properties/${propertyId}/videos`, token, {
    method: 'GET',
  });
}

/**
 * PATCH /api/admin/properties/:propertyId/videos/:videoId
 * Update video title.
 */
export async function updatePropertyVideoTitle(token, propertyId, videoId, title) {
  return adminRequest(`/admin/properties/${propertyId}/videos/${videoId}`, token, {
    method: 'PATCH',
    body: JSON.stringify({ title }),
  });
}

/**
 * PATCH /api/admin/properties/:propertyId/videos/reorder
 * Reorder property videos atomically.
 */
export async function reorderPropertyVideos(token, propertyId, videosOrder) {
  return adminRequest(`/admin/properties/${propertyId}/videos/reorder`, token, {
    method: 'PATCH',
    body: JSON.stringify({ videos: videosOrder }),
  });
}

/**
 * DELETE /api/admin/properties/:propertyId/videos/:videoId
 * Delete a property video from Cloudinary and database.
 */
export async function deletePropertyVideo(token, propertyId, videoId) {
  return adminRequest(`/admin/properties/${propertyId}/videos/${videoId}`, token, {
    method: 'DELETE',
  });
}


