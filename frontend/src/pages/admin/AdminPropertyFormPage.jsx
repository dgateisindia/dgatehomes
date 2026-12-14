import { usePropertyUnsavedChanges, UnsavedPropertyDialog } from '../../hooks/usePropertyUnsavedChanges.jsx';
import '../../styles/propertyUnsavedChanges.css';
import { configurationFieldName, isAdvancedPropertyField, validateAdvancedPropertyField } from '../../utils/advancedPropertyValidation';
import { PROPERTY_FIELD_NAMES, validatePropertyField } from '../../utils/propertyFieldValidation';
import '../../styles/propertyFieldValidation.css';
import '../../styles/adminPropertyActions.css';
import {
  toDateInputValue,
  BHK_OPTIONS,
  createPropertyFormDefaults,
  createPropertyMetaDefaults
} from '../../utils/adminPropertyFormDefaults.js';

import { useAdminMutationGuard } from '../../hooks/useAdminMutationGuard.js';
import {
    normalizeMasterList,
    buildMasterOptions,
    selectAllActiveAmenities,
    masterOptionLabel
  } from '../../utils/masterAssociationOptions';

  import {
    getAdminAmenities as getMasterAmenities,
    getAdminPropertyTypes as getMasterPropertyTypes,
    getAdminTags as getMasterTags
  } from '../../services/adminMasterDataService';
  import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@clerk/clerk-react';
import {
  ArrowLeft,
  Save,
  Building,
  IndianRupee,
  Maximize2,
  Landmark,
  Sparkles,
  Tag as TagIcon,
  Calendar,
  Image as ImageIcon,
  CheckCircle2,
  Check,
  FileText,
  Archive,
  AlertCircle,
  Loader2,
  ExternalLink,
  Trash2,
  Layers,
  Bed,
  Bath,
} from 'lucide-react';
import {
  getAdminPropertyById,
  createAdminProperty,
  updateAdminProperty,
  updateAdminPropertyStatus,

  getAdminProjects,
} from '../../services/adminPropertyService';



import { formatPrice, formatPriceRange, formatAreaRange } from '../../utils/formatters';
import { summarizeConfigurations } from '../../utils/configurationSummary';
import PrimaryButton from '../../components/common/PrimaryButton';
import PropertyImageManager from '../../components/admin/PropertyImageManager';
import PropertyVideoManager from '../../components/admin/PropertyVideoManager';





export default function AdminPropertyFormPage() {
  const { id } = useParams();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const { getToken } = useAuth();
  const guardAdminMutation = useAdminMutationGuard();

  const [propertyTypes, setPropertyTypes] = useState([]);
  const [amenities, setAmenities] = useState([]);

  const [availableTags, setAvailableTags] = useState([]);
  const [availableProjects, setAvailableProjects] = useState([]);

  const [formData, setFormData] = useState(createPropertyFormDefaults);

  const [propertyMeta, setPropertyMeta] = useState(createPropertyMetaDefaults);

  const [initialLoading, setInitialLoading] = useState(true);
  const [dependencyError, setDependencyError] = useState(null);
  const [originalProjectId, setOriginalProjectId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  const {
    isDirty,
    blocker,
    markLoaded,
    markSaved,
    allowSavedNavigation
  } = usePropertyUnsavedChanges({
    formData,
    initialLoading,
    dependencyError,
    submitting
  });


  const getFieldError = (control) => {
    if (!control || control.disabled) return '';

    const customError = isAdvancedPropertyField(control.name)
      ? validateAdvancedPropertyField(
          control.name,
          control.value,
          name => control.form?.elements.namedItem(name)?.value
        )
      : validatePropertyField(control.name, control.value);

    if (customError) return customError;

    return control.validity?.valid === false
      ? control.validationMessage || 'Please enter a valid value.'
      : '';
  };

  const updateFieldError = (control) => {
    if (
      !PROPERTY_FIELD_NAMES.includes(control?.name) &&
      !isAdvancedPropertyField(control?.name)
    ) return;

    const message = getFieldError(control);

    setFieldErrors(previous => ({
      ...previous,
      [control.name]: message
    }));
  };

  const fieldValidationProps = (name) => ({
    id: 'property-field-' + name,
    'aria-invalid': Boolean(fieldErrors[name]),
    'aria-describedby': fieldErrors[name]
      ? 'property-error-' + name
      : undefined
  });

  const renderFieldError = (name) => fieldErrors[name] ? (
    <div
      id={'property-error-' + name}
      className="property-field-error"
      role="alert"
    >
      {fieldErrors[name]}
    </div>
  ) : null;

  const handleFieldValidatedSubmit = (event) => {
    event.preventDefault();

    const errors = {};
    let firstInvalid = null;
    const currentForm = event.currentTarget;

    for (const control of Array.from(currentForm.elements)) {
      const name = control.name;

      if (
        !PROPERTY_FIELD_NAMES.includes(name) &&
        !isAdvancedPropertyField(name)
      ) continue;

      if (!control || control.disabled) continue;

      const message = getFieldError(control);

      if (message) {
        errors[name] = message;
        firstInvalid ||= control;
      }
    }

    setFieldErrors(errors);

    if (firstInvalid) {
      firstInvalid.focus();
      firstInvalid.scrollIntoView({
        behavior: 'smooth',
        block: 'center'
      });
      return;
    }

    return handleSubmit(event);
  };


  // Load tags, projects, and (if edit mode) existing property record
  const loadFormDependencies = useCallback(async () => {
    setInitialLoading(true);
    setDependencyError(null);
    setError(null);

    try {
      const token = await getToken();

      if (!token) {
        throw new Error('Authentication token is required.');
      }

      const [masterAmenityResponse, masterTypeResponse] =
        await Promise.all([
          getMasterAmenities(token),
          getMasterPropertyTypes(token)
        ]);

      const [tagsData, projectsData, propertyBundle] = await Promise.all([
        getMasterTags(token),
        getAdminProjects(token),
        isEditMode
          ? getAdminPropertyById(token, id)
          : Promise.resolve(null),
      ]);

      if (isEditMode && !propertyBundle?.property) {
        throw new Error('Property details unavailable.');
      }

      if (projectsData.some((p) => !Array.isArray(p.unitTypes))) {
        throw new Error('Project unit selector response is incomplete.');
      }

      setOriginalProjectId(
        String(propertyBundle?.property?.project_id ?? '')
      );

      const linkedTypeId = propertyBundle?.property?.property_type_id;

      if (
        isEditMode &&
        (
          !linkedTypeId ||
          !Array.isArray(propertyBundle?.amenities) ||
          !Array.isArray(propertyBundle?.tags)
        )
      ) {
        throw new Error(
          'Existing master associations are incomplete. Reload the form.'
        );
      }

      const masterTypes = normalizeMasterList(
        masterTypeResponse, 'Property types'
      );

      const masterAmenities = normalizeMasterList(
        masterAmenityResponse, 'Amenities'
      );

      const masterTags = normalizeMasterList(
        tagsData, 'Property tags'
      );

      const typeOptions = buildMasterOptions(
        masterTypes,
        isEditMode ? [linkedTypeId] : [],
        'Property types'
      );

      const amenityOptions = buildMasterOptions(
        masterAmenities,
        isEditMode
          ? propertyBundle.amenities.map(item => item.id)
          : [],
        'Amenities'
      );

      const tagOptions = buildMasterOptions(
        masterTags,
        isEditMode
          ? propertyBundle.tags.map(item => item.id)
          : [],
        'Property tags'
      );

      setPropertyTypes(typeOptions);
      setAmenities(amenityOptions);
      setAvailableTags(tagOptions);
      setAvailableProjects(projectsData);

      if (!isEditMode) {
        const defaults = createPropertyFormDefaults();
        markLoaded(defaults);
        setFormData(defaults);
      }

      if (isEditMode && propertyBundle && propertyBundle.property) {
        const p = propertyBundle.property;

        const incomingConfigs =
          Array.isArray(propertyBundle.configurations) && propertyBundle.configurations.length > 0
            ? propertyBundle.configurations
            : Array.isArray(p.configurations) && p.configurations.length > 0
            ? p.configurations
            : [];

        const initialBhkList =
          incomingConfigs.length > 0
            ? incomingConfigs.map((c) => c.bhk_type)
            : Array.isArray(p.bhk_configurations) && p.bhk_configurations.length > 0
            ? p.bhk_configurations
            : propertyBundle.bhkConfigurations && propertyBundle.bhkConfigurations.length > 0
            ? propertyBundle.bhkConfigurations
            : p.bedrooms
            ? [`${p.bedrooms} BHK`]
            : [];

        const initialConfigs =
          incomingConfigs.length > 0
            ? incomingConfigs.map((c) => ({
                bhk_type: c.bhk_type,
                bathrooms: c.bathrooms != null ? String(c.bathrooms) : '',
                min_area: c.min_area != null ? String(Number(c.min_area)) : '',
                max_area: c.max_area != null ? String(Number(c.max_area)) : '',
                area_unit: c.area_unit || p.area_unit || 'sqft',
                price: c.price != null ? String(Number(c.price)) : '',
                max_price: c.max_price != null ? String(Number(c.max_price)) : '',
                units_available: c.units_available != null ? String(c.units_available) : '',
                variant_name: c.variant_name || '',
                sort_order: c.sort_order ?? BHK_OPTIONS.indexOf(c.bhk_type),
              }))
            : initialBhkList.map((bhk, idx) => ({
                bhk_type: bhk,
                bathrooms: p.bathrooms != null ? String(p.bathrooms) : '',
                min_area: p.area != null ? String(Number(p.area)) : '',
                max_area: '',
                area_unit: p.area_unit || 'sqft',
                price: p.price != null ? String(Number(p.price)) : '',
                max_price: '',
                units_available: p.units_available != null ? String(p.units_available) : '',
                variant_name: '',
                sort_order: idx,
              }));

        const loadedForm = {
          title: p.title || '',
          description: p.description || '',
          price: p.price != null ? String(Number(p.price)) : '',
          price_per_sqft: p.price_per_sqft == null ? '' : String(p.price_per_sqft),
          show_price_per_sqft: Number(p.show_price_per_sqft) === 1,
          location: p.location || '',
          address: p.address || '',
          property_type_id: p.property_type_id ? String(p.property_type_id) : '',
          listing_type: p.listing_type || 'sale',
          bedrooms: p.bedrooms != null ? String(p.bedrooms) : '',
          bhk_configurations: initialBhkList,
          configurations: initialConfigs,
          bathrooms: p.bathrooms != null ? String(p.bathrooms) : '',
          area: p.area != null ? String(Number(p.area)) : '',
          area_unit: p.area_unit || 'sqft',
          units_available: p.units_available != null ? String(p.units_available) : '',
          listing_date: toDateInputValue(p.listing_date),
          possession_date: toDateInputValue(p.possession_date),
          expires_at: toDateInputValue(p.expires_at),
          is_featured: Boolean(p.is_featured),
          project_id: p.project_id ? String(p.project_id) : '',
          project_unit_type_id: p.project_unit_type_id ? String(p.project_unit_type_id) : '',
          amenity_ids: (propertyBundle.amenities || []).map((a) => Number(a.id)),
          tag_ids: (propertyBundle.tags || []).map((t) => Number(t.id)),
        };
        markLoaded(loadedForm);
        setFormData(loadedForm);

        setPropertyMeta({
          row_version: p.row_version,
          status: p.status || 'draft',
          slug: p.slug || '',
          published_at: p.published_at,
          archived_at: p.archived_at,
          images: propertyBundle.images || [],
          videos: propertyBundle.videos || [],
          property_type_segment: p.property_type_segment || propertyBundle.propertyType?.segment || '',
          property_type_name: p.property_type_name || propertyBundle.propertyType?.name || p.property_type || '',
          property_type_slug: p.property_type_slug || propertyBundle.propertyType?.slug || '',
        });
      }
    } catch (err) {
      console.error('[AdminPropertyFormPage] Failed to load form data:', err);
      setDependencyError(err.message || 'Failed to load property details.');
    } finally {
      setInitialLoading(false);
    }
  }, [getToken, id, isEditMode, markLoaded]);

  useEffect(() => {
    loadFormDependencies();
  }, [loadFormDependencies]);

  // Group amenities by category
  const amenitiesByCategory = useMemo(() => {
    const groups = {};
    for (const amenity of amenities) {
      const cat = amenity.category || 'General';
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(amenity);
    }
    return groups;
  }, [amenities]);

  // Filter unit types based on selected project_id
  const selectedProjectUnitTypes = useMemo(() => {
    if (!formData.project_id) return [];
    const proj = availableProjects.find((p) => String(p.id) === String(formData.project_id));
    return proj?.unitTypes || [];
  }, [availableProjects, formData.project_id]);

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => {
      const next = {
        ...prev,
        [name]: type === 'checkbox' ? checked : value,
      };
      // Reset unit type if project changes
      if (name === 'project_id' && String(prev.project_id) !== String(value)) {
        next.project_unit_type_id = '';
      }
      return next;
    });
  };

  const handleToggleAmenity = (amenityId) => {
    const numId = Number(amenityId);
    setFormData((prev) => {
      const exists = prev.amenity_ids.includes(numId);
      return {
        ...prev,
        amenity_ids: exists
          ? prev.amenity_ids.filter((item) => item !== numId)
          : [...prev.amenity_ids, numId],
      };
    });
  };

  const handleToggleTag = (tagId) => {
    const numId = Number(tagId);
    setFormData((prev) => {
      const exists = prev.tag_ids.includes(numId);
      return {
        ...prev,
        tag_ids: exists
          ? prev.tag_ids.filter((item) => item !== numId)
          : [...prev.tag_ids, numId],
      };
    });
  };

  // Confirmed non-residential check (Plot, Land, Commercial Site, Commercial Building)
  const isConfirmedNonResidential = useMemo(() => {
    // If no property type is chosen yet (e.g. fresh create form), it is NOT confirmed non-residential.
    if (!formData.property_type_id && !propertyMeta.property_type_name) {
      return false;
    }

    const idStr = String(formData.property_type_id || '');
    const pt =
      propertyTypes.find((item) => String(item.id) === idStr);

    const segment = (
      (pt && pt.segment) ||
      propertyMeta.property_type_segment ||
      ''
    ).toLowerCase().trim();

    const name = (
      (pt && pt.name) ||
      propertyMeta.property_type_name ||
      ''
    ).toLowerCase().trim();

    const slug = (
      (pt && pt.slug) ||
      propertyMeta.property_type_slug ||
      ''
    ).toLowerCase().trim();

    // 1. Explicit residential segment or known residential names -> NOT non-residential
    if (segment === 'residential') {
      return false;
    }
    const knownResidential = [
      'apartment',
      'villa',
      'independent house',
      'farm house',
      'independent-house',
      'farm-house',
    ];
    if (knownResidential.some((res) => name === res || slug === res || name.includes(res))) {
      return false;
    }

    // 2. Confirmed non-residential segments
    if (segment === 'commercial' || segment === 'land') {
      return true;
    }

    // 3. Confirmed non-residential names / slugs
    const knownNonResidential = [
      'plot',
      'land',
      'commercial site',
      'commercial building',
      'commercial-site',
      'commercial-building',
      'commercial',
    ];
    if (knownNonResidential.some((non) => name === non || slug === non || name.includes(non))) {
      return true;
    }

    return false;
  }, [propertyTypes, formData.property_type_id, propertyMeta]);

  const showBhkSelector = !isConfirmedNonResidential;

  const derivedConfigSummary = useMemo(() => {
    if (!showBhkSelector || !formData.configurations || formData.configurations.length === 0) {
      return null;
    }

    return summarizeConfigurations(
      formData.configurations,
      formData.area_unit || 'sqft'
    );

  }, [
    showBhkSelector,
    formData.configurations,
    formData.area_unit
  ]);

  const handleToggleBhk = (bhk) => {
    setFormData((prev) => {
      const exists = prev.bhk_configurations.includes(bhk);

      if (exists) {
        // Check if configuration contains user-entered data before removing
        const existingConfig = prev.configurations?.find((c) => c.bhk_type === bhk);
        const hasData =
          existingConfig &&
          (Boolean(existingConfig.min_area) ||
            Boolean(existingConfig.max_area) ||
            Boolean(existingConfig.price) ||
            Boolean(existingConfig.max_price) ||
            Boolean(existingConfig.units_available) ||
            (existingConfig.bathrooms !== '' && existingConfig.bathrooms != null));

        if (hasData) {
          const confirmed = window.confirm(
            `Are you sure you want to remove the ${bhk} configuration? All entered specifications for this unit will be lost.`
          );
          if (!confirmed) {
            return prev;
          }
        }

        const updatedBhks = prev.bhk_configurations.filter((item) => item !== bhk);
        const updatedConfigs = (prev.configurations || []).filter((item) => item.bhk_type !== bhk);

        // Derive fallback numeric bedrooms from remaining configurations
        let derivedBedrooms = '';
        for (const item of updatedBhks) {
          const match = item.match(/^(\d+)/);
          if (match) {
            derivedBedrooms = match[1];
            break;
          }
        }

        return {
          ...prev,
          bhk_configurations: updatedBhks,
          configurations: updatedConfigs,
          bedrooms: derivedBedrooms,
        };
      } else {
        const updatedBhks = [...prev.bhk_configurations, bhk];
        updatedBhks.sort((a, b) => BHK_OPTIONS.indexOf(a) - BHK_OPTIONS.indexOf(b));

        const newConfig = {
          bhk_type: bhk,
          bathrooms: '',
          min_area: '',
          max_area: '',
          area_unit: prev.area_unit || 'sqft',
          price: '',
          max_price: '',
          units_available: '',
          variant_name: '',
          sort_order: BHK_OPTIONS.indexOf(bhk),
        };

        const updatedConfigs = [...(prev.configurations || []), newConfig];
        updatedConfigs.sort((a, b) => BHK_OPTIONS.indexOf(a.bhk_type) - BHK_OPTIONS.indexOf(b.bhk_type));

        let derivedBedrooms = prev.bedrooms;
        if (!derivedBedrooms) {
          for (const item of updatedBhks) {
            const match = item.match(/^(\d+)/);
            if (match) {
              derivedBedrooms = match[1];
              break;
            }
          }
        }

        return {
          ...prev,
          bhk_configurations: updatedBhks,
          configurations: updatedConfigs,
          bedrooms: derivedBedrooms,
        };
      }
    });
  };

  const handleRemoveConfiguration = (bhk) => {
    const existingConfig = formData.configurations?.find((c) => c.bhk_type === bhk);
    const hasData =
      existingConfig &&
      (Boolean(existingConfig.min_area) ||
        Boolean(existingConfig.max_area) ||
        Boolean(existingConfig.price) ||
        Boolean(existingConfig.max_price) ||
        Boolean(existingConfig.units_available) ||
        (existingConfig.bathrooms !== '' && existingConfig.bathrooms != null));

    if (hasData) {
      const confirmed = window.confirm(
        `Are you sure you want to remove the ${bhk} configuration? All entered specifications for this unit will be lost.`
      );
      if (!confirmed) {
        return;
      }
    }

    setFormData((prev) => {
      const updatedBhks = prev.bhk_configurations.filter((item) => item !== bhk);
      const updatedConfigs = (prev.configurations || []).filter((item) => item.bhk_type !== bhk);

      let derivedBedrooms = '';
      for (const item of updatedBhks) {
        const match = item.match(/^(\d+)/);
        if (match) {
          derivedBedrooms = match[1];
          break;
        }
      }

      return {
        ...prev,
        bhk_configurations: updatedBhks,
        configurations: updatedConfigs,
        bedrooms: derivedBedrooms,
      };
    });
  };

  const handleConfigChange = (bhk, field, value) => {
    setFormData((prev) => {
      const updated = (prev.configurations || []).map((c) => {
        if (c.bhk_type === bhk) {
          return { ...c, [field]: value };
        }
        return c;
      });
      return {
        ...prev,
        configurations: updated,
      };
    });
  };

  const handleSubmit = guardAdminMutation(async (e) => {
    e.preventDefault();
    if (initialLoading || dependencyError) return;
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const token = await getToken();

      const finalConfigurations =
        showBhkSelector && Array.isArray(formData.configurations) && formData.configurations.length > 0
          ? formData.configurations.map((c) => ({
              bhk_type: c.bhk_type,
              bathrooms: c.bathrooms !== '' && c.bathrooms != null ? Number(c.bathrooms) : null,
              min_area: c.min_area !== '' && c.min_area != null ? Number(c.min_area) : null,
              max_area: c.max_area !== '' && c.max_area != null ? Number(c.max_area) : null,
              area_unit: c.area_unit || formData.area_unit || 'sqft',
              price: c.price !== '' && c.price != null ? Number(c.price) : null,
              max_price: c.max_price !== '' && c.max_price != null ? Number(c.max_price) : null,
              units_available:
                c.units_available !== '' && c.units_available != null ? Number(c.units_available) : null,
              variant_name: c.variant_name || null,
              sort_order: BHK_OPTIONS.indexOf(c.bhk_type),
            }))
          : [];

      const basePrice =
        derivedConfigSummary?.minPrice ??
        (
          String(formData.price ?? '').trim() === ''
            ? null
            : Number(formData.price)
        );

      const payload = {
        ...(isEditMode ? { row_version: propertyMeta.row_version } : {}),
        title: formData.title.trim(),
        description: formData.description.trim(),
        price: basePrice,
        price_per_sqft: formData.price_per_sqft === '' ? null : formData.price_per_sqft,
        show_price_per_sqft: Boolean(formData.show_price_per_sqft),
        location: formData.location.trim(),
        address: formData.address.trim(),
        property_type_id: Number(formData.property_type_id),
        listing_type: formData.listing_type,
        bhk_configurations: showBhkSelector ? formData.bhk_configurations : [],
        configurations: finalConfigurations,
        bedrooms:
          showBhkSelector && formData.bedrooms !== '' && formData.bedrooms != null
            ? Number(formData.bedrooms)
            : null,
        bathrooms:
          showBhkSelector && finalConfigurations.length > 0
            ? (derivedConfigSummary?.minBath ?? (formData.bathrooms !== '' ? Number(formData.bathrooms) : null))
            : formData.bathrooms !== ''
            ? Number(formData.bathrooms)
            : null,
        area:
          showBhkSelector && finalConfigurations.length > 0
            ? (derivedConfigSummary?.minArea ?? (formData.area !== '' ? Number(formData.area) : null))
            : formData.area !== ''
            ? Number(formData.area)
            : null,
        area_unit: formData.area_unit || 'sqft',
        units_available:
          showBhkSelector && finalConfigurations.length > 0
            ? (derivedConfigSummary?.unitsKnown ? derivedConfigSummary.totalUnits : (formData.units_available !== '' ? Number(formData.units_available) : null))
            : formData.units_available !== ''
            ? Number(formData.units_available)
            : null,
        listing_date: formData.listing_date || null,
        possession_date: formData.possession_date || null,
        expires_at: formData.expires_at || null,
        is_featured: Boolean(formData.is_featured),
        project_id: formData.project_id ? Number(formData.project_id) : null,
        project_unit_type_id: formData.project_unit_type_id
          ? Number(formData.project_unit_type_id)
          : null,
        amenity_ids: formData.amenity_ids,
        tag_ids: formData.tag_ids,
      };

      if (isEditMode) {
        const res = await updateAdminProperty(token, id, payload);
        markSaved(formData);
        if (res.data?.property) {
          setPropertyMeta((prev) => ({
            ...prev,
            row_version: res.data.property.row_version,
            status: res.data.property.status,
            slug: res.data.property.slug,
          }));
        }
        if (e.nativeEvent?.submitter?.value !== 'continue-editing') {
          allowSavedNavigation();
          navigate('/admin/properties', {
            replace: true,
            state: { propertySaved: true }
          });
          return;
        }

        setSuccessMessage('Property changes saved successfully.');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        const res = await createAdminProperty(token, payload);
        markSaved(formData);
        allowSavedNavigation();
        const createdId = res.data?.property?.id;
        if (createdId) {
          navigate(`/admin/properties/${createdId}/edit`, { replace: true });
        } else {
          navigate('/admin/properties');
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to save property.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmitting(false);
    }
  });

  const handleStatusTransition = guardAdminMutation(async (newStatus) => {
    if (!isEditMode || initialLoading || dependencyError) return;
    setStatusUpdating(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const token = await getToken();
      const res = await updateAdminPropertyStatus(
        token,
        id,
        newStatus,
        `Status changed to ${newStatus} from property editor`,
        propertyMeta.row_version
      );
      if (res.data?.property) {
        setPropertyMeta((prev) => ({
          ...prev,
          row_version: res.data.property.row_version,
          status: res.data.property.status,
          published_at: res.data.property.published_at,
          archived_at: res.data.property.archived_at,
        }));
      }
      setSuccessMessage(`Property status updated to ${newStatus.toUpperCase()}.`);
    } catch (err) {
      setError(err.message || 'Failed to update status.');
    } finally {
      setStatusUpdating(false);
    }
  });

  if (initialLoading) {
    return (
      <div style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.85rem' }}>
        <Loader2 size={32} style={{ color: 'var(--color-yellow-primary)', animation: 'spin 1s linear infinite' }} />
        <span style={{ fontSize: '0.9rem', fontWeight: '600', color: '#64748b' }}>
          {isEditMode ? 'Loading property configuration...' : 'Preparing property form...'}
        </span>
      </div>
    );
  }

  if (dependencyError) {
    return (
      <div role="alert" style={{ padding: '2rem' }}>
        <p>{dependencyError}</p>
        <button
          type="button"
          onClick={loadFormDependencies}
        >
          Retry loading
        </button>
        <Link to="/admin/properties">
          {' '}Back to properties
        </Link>
      </div>
    );
  }

  const sectionCardStyle = {
    backgroundColor: '#ffffff',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--color-border)',
    padding: '1.5rem 1.75rem',
    marginBottom: '1.5rem',
    boxShadow: 'var(--shadow-sm)',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.78rem',
    fontWeight: '700',
    color: '#334155',
    marginBottom: '0.4rem',
  };

  const inputStyle = {
    width: '100%',
    padding: '0.6rem 0.85rem',
    borderRadius: '6px',
    border: '1px solid var(--color-border)',
    fontSize: '0.88rem',
    color: 'var(--color-black)',
    backgroundColor: '#ffffff',
    outline: 'none',
  };

  return (
    <div style={{ padding: '1.75rem 2rem', maxWidth: '1080px', margin: '0 auto' }}>
      <UnsavedPropertyDialog
        blocker={blocker}
        submitting={submitting}
      />

      {isDirty && (
        <div
          role="status"
          className="property-unsaved-indicator"
        >
          Unsaved changes
        </div>
      )}

      {/* Top Action Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <Link
            to="/admin/properties"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.8rem',
              fontWeight: '700',
              color: '#64748b',
              textDecoration: 'none',
              marginBottom: '0.35rem',
            }}
          >
            <ArrowLeft size={14} /> Back to Properties List
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: '1.5rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
              {isEditMode ? `Edit Property #${id}` : 'Create New Property'}
            </h1>
            {isEditMode && (
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: '800',
                  padding: '0.22rem 0.65rem',
                  borderRadius: '100px',
                  textTransform: 'uppercase',
                  backgroundColor:
                    propertyMeta.status === 'published'
                      ? '#dcfce7'
                      : propertyMeta.status === 'draft'
                      ? '#fef8eb'
                      : '#f1f5f9',
                  color:
                    propertyMeta.status === 'published'
                      ? '#15803d'
                      : propertyMeta.status === 'draft'
                      ? '#855302'
                      : '#64748b',
                }}
              >
                {propertyMeta.status}
              </span>
            )}
          </div>
        </div>

        {/* Status Quick Controls (Edit Mode) */}
        {isEditMode && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {propertyMeta.status === 'published' && propertyMeta.slug && (
              <Link
                to={`/properties/${propertyMeta.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.48rem 0.85rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid var(--color-border)',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  color: '#334155',
                  textDecoration: 'none',
                }}
              >
                View Live <ExternalLink size={13} />
              </Link>
            )}

            {propertyMeta.status !== 'published' && (
              <button
                type="button"
                onClick={() => handleStatusTransition('published')}
                disabled={statusUpdating || submitting}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.48rem 0.9rem',
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  cursor: statusUpdating ? 'not-allowed' : 'pointer',
                }}
              >
                <CheckCircle2 size={14} /> Publish Listing
              </button>
            )}

            {propertyMeta.status !== 'draft' && (
              <button
                type="button"
                onClick={() => handleStatusTransition('draft')}
                disabled={statusUpdating || submitting}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.48rem 0.85rem',
                  backgroundColor: '#fef8eb',
                  color: '#855302',
                  border: '1px solid #fde68a',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  cursor: statusUpdating ? 'not-allowed' : 'pointer',
                }}
              >
                <FileText size={14} /> Move to Draft
              </button>
            )}

            {propertyMeta.status !== 'archived' && (
              <button
                type="button"
                onClick={() => handleStatusTransition('archived')}
                disabled={statusUpdating || submitting}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.48rem 0.85rem',
                  backgroundColor: '#f1f5f9',
                  color: '#475569',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: '700',
                  cursor: statusUpdating ? 'not-allowed' : 'pointer',
                }}
              >
                <Archive size={14} /> Archive
              </button>
            )}
          </div>
        )}
      </div>

      {/* Notifications */}
      {error && (
        <div
          style={{
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            padding: '0.95rem 1.25rem',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.55rem',
            fontSize: '0.88rem',
            fontWeight: '600',
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div
          style={{
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            padding: '0.95rem 1.25rem',
            borderRadius: 'var(--radius-md)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.88rem',
            fontWeight: '600',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <CheckCircle2 size={18} />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', fontWeight: '800' }}
          >
            ✕
          </button>
        </div>
      )}

      <form
        onSubmit={handleFieldValidatedSubmit}
        onInvalidCapture={event => updateFieldError(event.target)}
        onBlur={event => updateFieldError(event.target)}
        onChangeCapture={event => {
          const control = event.target;
          if (fieldErrors[control.name]) {
            updateFieldError(control);
          }

          if (isAdvancedPropertyField(control.name)) {
            for (const field of Array.from(event.currentTarget.elements)) {
              if (
                field !== control &&
                fieldErrors[field.name] &&
                isAdvancedPropertyField(field.name)
              ) {
                updateFieldError(field);
              }
            }
          }
        }}
      >
        {/* 1. Basic Information */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
            <Building size={18} style={{ color: 'var(--color-yellow-primary)' }} />
            <h2 style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
              1. Basic Information
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.15rem' }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label style={labelStyle} htmlFor="property-field-title">
                Property Title <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                {...fieldValidationProps("title")}
                name="title"
                required
                minLength={3}
                maxLength={200}
                value={formData.title}
                onChange={handleInputChange}
                placeholder="e.g. Dgate Aurelia 4 BHK Luxury Villa in Whitefield"
                style={inputStyle}
              />
                {renderFieldError("title")}
            </div>

            <div>
              <label style={labelStyle} htmlFor="property-field-property_type_id">
                Property Type <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <select
                {...fieldValidationProps("property_type_id")}
                name="property_type_id"
                required
                value={formData.property_type_id}
                onChange={handleInputChange}
                disabled={initialLoading}
                style={inputStyle}
              >
                <option value="">Select Property Type</option>
                {propertyTypes.map((pt) => (
                  <option key={pt.id} value={pt.id}>
                    {masterOptionLabel(pt)} ({pt.segment})
                  </option>
                ))}
              </select>
                {renderFieldError("property_type_id")}
            </div>

            <div>
              <label style={labelStyle} htmlFor="property-field-listing_type">
                Listing Type <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <select
                {...fieldValidationProps("listing_type")}
                name="listing_type"
                required
                value={formData.listing_type}
                onChange={handleInputChange}
                style={inputStyle}
              >
                <option value="sale">For Sale (Buy)</option>
                <option value="rent">For Rent (Lease)</option>
              </select>
                {renderFieldError("listing_type")}
            </div>

            <div>
              <label style={labelStyle} htmlFor="property-field-location">
                Location / Micro-market <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                {...fieldValidationProps("location")}
                name="location"
                required
                maxLength={150}
                value={formData.location}
                onChange={handleInputChange}
                placeholder="e.g. Whitefield, Indiranagar, Hebbal"
                style={inputStyle}
              />
                {renderFieldError("location")}
            </div>

            <div>
              <label style={labelStyle} htmlFor="property-field-address">
                Full Street Address <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input
                type="text"
                {...fieldValidationProps("address")}
                name="address"
                required
                maxLength={500}
                value={formData.address}
                onChange={handleInputChange}
                placeholder="e.g. Plot 42, ITPL Main Road, Whitefield, Bengaluru 560066"
                style={inputStyle}
              />
                {renderFieldError("address")}
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label style={labelStyle} htmlFor="property-field-description">
                Detailed Property Description <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <textarea
                {...fieldValidationProps("description")}
                name="description"
                required
                minLength={10}
                rows={4}
                value={formData.description}
                onChange={handleInputChange}
                placeholder="Describe architectural highlights, connectivity, specifications, and investment potential..."
                style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.5 }}
              />
                {renderFieldError("description")}
            </div>
          </div>
        </div>

        {/* 2. Pricing */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
            <IndianRupee size={18} style={{ color: 'var(--color-yellow-primary)' }} />
            <h2 style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
              2. Pricing
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.15rem', alignItems: 'center' }}>
            <div>
              <label style={labelStyle} htmlFor="property-field-price">
                Overall / Starting Price (in INR){' '}
                {(!showBhkSelector || !formData.configurations || formData.configurations.length === 0) && (
                  <span style={{ color: '#dc2626' }}>*</span>
                )}
              </label>
              <input
                type="number"
                {...fieldValidationProps("price")}
                name="price"
                required={!showBhkSelector || !formData.configurations || formData.configurations.length === 0}
                min="1"
                step="any"
                value={derivedConfigSummary?.minPrice ?? formData.price}
                readOnly={derivedConfigSummary?.minPrice != null}
                onChange={handleInputChange}
                placeholder={
                  derivedConfigSummary?.minPrice
                    ? `Auto-derived: ${derivedConfigSummary.minPrice}`
                    : 'e.g. 14500000'
                }
                style={inputStyle}
              />
                {renderFieldError("price")}
              {showBhkSelector && formData.configurations && formData.configurations.length > 0 && derivedConfigSummary?.minPrice && (
                <div style={{ fontSize: '0.74rem', color: '#059669', marginTop: '0.35rem', fontWeight: '600' }}>
                  Auto-derived from lowest unit configuration price: {formatPrice(derivedConfigSummary.minPrice)}
                </div>
              )}
            </div>

            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid var(--color-border)',
                borderRadius: '8px',
                padding: '0.85rem 1.15rem',
              }}
            >
              <div style={{ fontSize: '0.72rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
                Formatted Display Preview
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: '900', color: 'var(--color-black-heading)', marginTop: '0.2rem' }}>
                {derivedConfigSummary?.minPrice != null
                  ? formatPrice(derivedConfigSummary.minPrice, formData.listing_type)
                  : formData.price
                  ? formatPrice(formData.price, formData.listing_type)
                  : '₹ —'}
              </div>
              {isEditMode && (
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>
                  Note: Modifying price automatically records an audit entry in <code>property_price_history</code>.
                </div>
              )}
            </div>
          </div>
        </div>

        <div style={sectionCardStyle}>
          <label style={labelStyle} htmlFor="property-field-price_per_sqft">Price per Sq. Ft. (₹) — Optional</label>
          <input {...fieldValidationProps("price_per_sqft")} name="price_per_sqft" type="number" min="0.01" max="9999999999999.99" step="0.01" value={formData.price_per_sqft} onChange={handleInputChange} required={formData.show_price_per_sqft} style={inputStyle} placeholder="e.g. 8500" />
          {renderFieldError("price_per_sqft")}
          <label style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '0.75rem' }}>
            <input type="checkbox" name="show_price_per_sqft" checked={formData.show_price_per_sqft} onChange={handleInputChange} /> Display only price per sq. ft. on website
          </label>
          <p style={{ fontSize: '0.8rem', color: '#64748b' }}>When enabled, the website shows this rate instead of the overall starting price. The stored total price and price history are unchanged.</p>
        </div>

        {/* 3. Property Details */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
            <Maximize2 size={18} style={{ color: 'var(--color-yellow-primary)' }} />
            <h2 style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
              3. Property Details &amp; Specifications
            </h2>
          </div>

          {/* Full-width Multi-BHK Configuration Selector */}
          {showBhkSelector && (
            <div
              style={{
                width: '100%',
                boxSizing: 'border-box',
                marginBottom: '1.5rem',
                padding: '1.25rem',
                backgroundColor: '#f8fafc',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid #e2e8f0',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '0.45rem',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.92rem',
                      fontWeight: '800',
                      color: 'var(--color-navy-primary, #171052)',
                      marginBottom: '0.2rem',
                    }}
                  >
                    Residential Unit Configurations (BHK)
                  </label>
                  <p style={{ fontSize: '0.8rem', color: '#64748b', margin: 0 }}>
                    Select configurations available for this residential property. Each selected BHK will generate a dynamic specification card below.
                  </p>
                </div>

                {formData.bhk_configurations.length > 0 && (
                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: '700',
                      padding: '0.25rem 0.65rem',
                      borderRadius: '12px',
                      backgroundColor: 'rgba(23, 16, 82, 0.08)',
                      color: 'var(--color-navy-primary, #171052)',
                    }}
                  >
                    {formData.bhk_configurations.length} selected
                  </span>
                )}
              </div>

              {/* Multi-select Buttons */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.65rem',
                  marginTop: '0.85rem',
                }}
              >
                {BHK_OPTIONS.map((bhk) => {
                  const isSelected = formData.bhk_configurations.includes(bhk);
                  return (
                    <button
                      key={bhk}
                      type="button"
                      onClick={() => handleToggleBhk(bhk)}
                      style={{
                        padding: '0.5rem 1.1rem',
                        borderRadius: '24px',
                        fontSize: '0.88rem',
                        fontWeight: isSelected ? '700' : '600',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease-in-out',
                        border: isSelected
                          ? '1.5px solid var(--color-navy-primary, #171052)'
                          : '1px solid #cbd5e1',
                        backgroundColor: isSelected
                          ? 'var(--color-navy-primary, #171052)'
                          : '#ffffff',
                        color: isSelected ? '#ffffff' : '#334155',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        boxShadow: isSelected
                          ? '0 2px 6px rgba(23, 16, 82, 0.2)'
                          : '0 1px 2px rgba(0, 0, 0, 0.03)',
                      }}
                    >
                      {isSelected && <Check size={15} style={{ strokeWidth: 3 }} />}
                      {bhk}
                    </button>
                  );
                })}
              </div>

              {/* Active Layouts Summary */}
              {formData.bhk_configurations.length > 0 ? (
                <div
                  style={{
                    marginTop: '0.85rem',
                    paddingTop: '0.75rem',
                    borderTop: '1px solid #e2e8f0',
                    fontSize: '0.84rem',
                    color: '#475569',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    flexWrap: 'wrap',
                  }}
                >
                  <span>Active Configurations:</span>
                  <span
                    style={{
                      fontWeight: '800',
                      color: 'var(--color-navy-primary, #171052)',
                      letterSpacing: '0.02em',
                    }}
                  >
                    {formData.bhk_configurations.join(' + ')}
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    marginTop: '0.75rem',
                    fontSize: '0.8rem',
                    color: '#94a3b8',
                    fontStyle: 'italic',
                  }}
                >
                  No configurations selected yet. Click any options above to select.
                </div>
              )}
            </div>
          )}

          {/* DYNAMIC SPECIFICATION CARDS FOR SELECTED BHKs */}
          {showBhkSelector && formData.configurations && formData.configurations.length > 0 ? (
            <div style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingBottom: '0.5rem',
                  borderBottom: '1.5px solid #e2e8f0',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div>
                  <h3
                    style={{
                      fontSize: '0.98rem',
                      fontWeight: '800',
                      color: 'var(--color-navy-primary, #171052)',
                      margin: 0,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                    }}
                  >
                    <Layers size={17} />
                    Unit Configuration Specifications ({formData.configurations.length})
                  </h3>
                  <p style={{ fontSize: '0.78rem', color: '#64748b', margin: '0.2rem 0 0 0' }}>
                    Configure specific bathrooms, area range, starting price, and units available for each BHK.
                  </p>
                </div>
              </div>

              {formData.configurations.map((config) => {
                const bhk = config.bhk_type;
                return (
                  <div
                    key={bhk}
                    className="bhk-spec-card"
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '8px',
                      border: '1.5px solid #cbd5e1',
                      padding: '1.15rem 1.25rem',
                      boxShadow: '0 2px 4px rgba(0,0,0,0.03)',
                      transition: 'border-color 0.15s ease',
                    }}
                  >
                    {/* Card Header */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        marginBottom: '1rem',
                        paddingBottom: '0.65rem',
                        borderBottom: '1px solid #f1f5f9',
                        flexWrap: 'wrap',
                        gap: '0.5rem',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            backgroundColor: 'var(--color-navy-primary, #171052)',
                            color: '#ffffff',
                            fontWeight: '800',
                            fontSize: '0.88rem',
                            padding: '0.35rem 0.85rem',
                            borderRadius: '6px',
                            boxShadow: '0 1px 3px rgba(23, 16, 82, 0.2)',
                          }}
                        >
                          <Bed size={15} />
                          {bhk}
                        </span>

                        {config.price && (
                          <span
                            style={{
                              fontSize: '0.82rem',
                              fontWeight: '700',
                              color: '#15803d',
                              backgroundColor: '#f0fdf4',
                              padding: '0.25rem 0.65rem',
                              borderRadius: '4px',
                              border: '1px solid #bbf7d0',
                            }}
                          >
                            Starting: {formatPrice(config.price)}
                            {config.max_price ? ` - ${formatPrice(config.max_price)}` : ''}
                          </span>
                        )}

                        {config.min_area && (
                          <span
                            style={{
                              fontSize: '0.82rem',
                              fontWeight: '600',
                              color: '#475569',
                              backgroundColor: '#f8fafc',
                              padding: '0.25rem 0.65rem',
                              borderRadius: '4px',
                              border: '1px solid #e2e8f0',
                            }}
                          >
                            {config.min_area}
                            {config.max_area ? ` - ${config.max_area}` : ''} {config.area_unit || 'sqft'}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveConfiguration(bhk)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          backgroundColor: '#fff1f2',
                          color: '#e11d48',
                          border: '1px solid #fecdd3',
                          padding: '0.35rem 0.75rem',
                          borderRadius: '6px',
                          fontSize: '0.78rem',
                          fontWeight: '700',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = '#ffe4e6';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = '#fff1f2';
                        }}
                      >
                        <Trash2 size={14} />
                        Remove
                      </button>
                    </div>

                    {/* Configuration Inputs Grid */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                        gap: '0.85rem',
                      }}
                    >
                      <div>
                        <label style={labelStyle} htmlFor={'property-field-' + configurationFieldName(bhk, 'bathrooms')}>
                          Bathrooms
                        </label>
                        <input name={configurationFieldName(bhk, 'bathrooms')} {...fieldValidationProps(configurationFieldName(bhk, 'bathrooms'))}
                          type="number"
                          min="0"
                          max="50"
                          value={config.bathrooms ?? ''}
                          onChange={(e) => handleConfigChange(bhk, 'bathrooms', e.target.value)}
                          placeholder="e.g. 2"
                          style={inputStyle}
                        />
                {renderFieldError(configurationFieldName(bhk, 'bathrooms'))}
                      </div>

                      <div>
                        <label style={labelStyle} htmlFor={'property-field-' + configurationFieldName(bhk, 'min_area')}>
                          Min Area <span style={{ color: '#dc2626' }}>*</span>
                        </label>
                        <input name={configurationFieldName(bhk, 'min_area')} {...fieldValidationProps(configurationFieldName(bhk, 'min_area'))}
                          type="number"
                          min="1"
                          step="any"
                          value={config.min_area || ''}
                          onChange={(e) => handleConfigChange(bhk, 'min_area', e.target.value)}
                          placeholder="e.g. 1000"
                          style={inputStyle}
                        />
                {renderFieldError(configurationFieldName(bhk, 'min_area'))}
                      </div>

                      <div>
                        <label style={labelStyle} htmlFor={'property-field-' + configurationFieldName(bhk, 'max_area')}>
                          Max Area (Optional)
                        </label>
                        <input name={configurationFieldName(bhk, 'max_area')} {...fieldValidationProps(configurationFieldName(bhk, 'max_area'))}
                          type="number"
                          min={config.min_area ? Number(config.min_area) : 1}
                          step="any"
                          value={config.max_area || ''}
                          onChange={(e) => handleConfigChange(bhk, 'max_area', e.target.value)}
                          placeholder="e.g. 1250"
                          style={inputStyle}
                        />
                {renderFieldError(configurationFieldName(bhk, 'max_area'))}
                      </div>

                      <div>
                        <label style={labelStyle} htmlFor={'property-field-' + configurationFieldName(bhk, 'area_unit')}>
                          Area Unit
                        </label>
                        <select name={configurationFieldName(bhk, 'area_unit')} {...fieldValidationProps(configurationFieldName(bhk, 'area_unit'))}
                          value={config.area_unit || 'sqft'}
                          onChange={(e) => handleConfigChange(bhk, 'area_unit', e.target.value)}
                          style={inputStyle}
                        >
                          <option value="sqft">Square Feet (sq.ft)</option>
                          <option value="sqm">Square Meters (sq.m)</option>
                          <option value="acre">Acres</option>
                          <option value="gunta">Guntas</option>
                        </select>
                {renderFieldError(configurationFieldName(bhk, 'area_unit'))}
                      </div>

                      <div>
                        <label style={labelStyle} htmlFor={'property-field-' + configurationFieldName(bhk, 'price')}>
                          Starting Price (₹) <span style={{ color: '#dc2626' }}>*</span>
                        </label>
                        <input name={configurationFieldName(bhk, 'price')} {...fieldValidationProps(configurationFieldName(bhk, 'price'))}
                          type="number"
                          min="1"
                          step="any"
                          value={config.price || ''}
                          onChange={(e) => handleConfigChange(bhk, 'price', e.target.value)}
                          placeholder="e.g. 7500000"
                          style={inputStyle}
                        />
                {renderFieldError(configurationFieldName(bhk, 'price'))}
                      </div>

                      <div>
                        <label style={labelStyle} htmlFor={'property-field-' + configurationFieldName(bhk, 'max_price')}>
                          Max Price (Optional, ₹)
                        </label>
                        <input name={configurationFieldName(bhk, 'max_price')} {...fieldValidationProps(configurationFieldName(bhk, 'max_price'))}
                          type="number"
                          min={config.price ? Number(config.price) : 1}
                          step="any"
                          value={config.max_price || ''}
                          onChange={(e) => handleConfigChange(bhk, 'max_price', e.target.value)}
                          placeholder="e.g. 8500000"
                          style={inputStyle}
                        />
                {renderFieldError(configurationFieldName(bhk, 'max_price'))}
                      </div>

                      <div>
                        <label style={labelStyle} htmlFor={'property-field-' + configurationFieldName(bhk, 'units_available')}>
                          Units Available
                        </label>
                        <input name={configurationFieldName(bhk, 'units_available')} {...fieldValidationProps(configurationFieldName(bhk, 'units_available'))}
                          type="number"
                          min="0"
                          value={config.units_available ?? ''}
                          onChange={(e) => handleConfigChange(bhk, 'units_available', e.target.value)}
                          placeholder="e.g. 8"
                          style={inputStyle}
                        />
                {renderFieldError(configurationFieldName(bhk, 'units_available'))}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Derived Summary Banner */}
              {derivedConfigSummary && (
                <div
                  style={{
                    padding: '0.9rem 1.25rem',
                    backgroundColor: '#eff6ff',
                    borderRadius: '8px',
                    border: '1.5px solid #bfdbfe',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.85rem',
                    fontSize: '0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#1e40af', fontWeight: '700' }}>
                    <Sparkles size={16} />
                    <span>Derived Property Summary:</span>
                  </div>
                  <div style={{ display: 'flex', gap: '1.25rem', flexWrap: 'wrap', fontWeight: '700', color: '#1e3a8a' }}>
                    {derivedConfigSummary.minPrice && (
                      <span>Price: {formatPriceRange(derivedConfigSummary.minPrice, derivedConfigSummary.maxPrice)}</span>
                    )}
                    {derivedConfigSummary.minArea && (
                      <span>Area: {formatAreaRange(derivedConfigSummary.minArea, derivedConfigSummary.maxArea, formData.area_unit || 'sqft')}</span>
                    )}
                    {derivedConfigSummary.totalUnits != null && (
                      <span>Total Units: {derivedConfigSummary.totalUnits}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Common Specification Inputs: displayed only for non-residential or when no BHK configurations are active */
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1.15rem' }}>
              <div>
                <label style={labelStyle} htmlFor="property-field-bathrooms">Bathrooms</label>
                <input
                  type="number"
                  {...fieldValidationProps("bathrooms")}
                name="bathrooms"
                  min="0"
                  max="100"
                  value={formData.bathrooms}
                  onChange={handleInputChange}
                  placeholder="e.g. 3"
                  style={inputStyle}
                />
                {renderFieldError("bathrooms")}
              </div>

              <div>
                <label style={labelStyle} htmlFor="property-field-area">Area</label>
                <input
                  type="number"
                  {...fieldValidationProps("area")}
                name="area"
                  min="1"
                  step="any"
                  value={formData.area}
                  onChange={handleInputChange}
                  placeholder="e.g. 2150"
                  style={inputStyle}
                />
                {renderFieldError("area")}
              </div>

              <div>
                <label style={labelStyle} htmlFor={'property-field-' + "area_unit"}>Area Unit</label>
                <select {...fieldValidationProps("area_unit")}
                  name="area_unit"
                  value={formData.area_unit}
                  onChange={handleInputChange}
                  style={inputStyle}
                >
                  <option value="sqft">Square Feet (sq.ft)</option>
                  <option value="sqm">Square Meters (sq.m)</option>
                  <option value="acre">Acres</option>
                  <option value="gunta">Guntas</option>
                </select>
                {renderFieldError("area_unit")}
              </div>

              <div>
                <label style={labelStyle} htmlFor="property-field-units_available">Units Available</label>
                <input
                  type="number"
                  {...fieldValidationProps("units_available")}
                name="units_available"
                  min="0"
                  value={formData.units_available}
                  onChange={handleInputChange}
                  placeholder="e.g. 5"
                  style={inputStyle}
                />
                {renderFieldError("units_available")}
              </div>
            </div>
          )}
        </div>

        {/* 4. Project Information */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
            <Landmark size={18} style={{ color: 'var(--color-yellow-primary)' }} />
            <h2 style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
              4. Project Information (Optional)
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.15rem' }}>
            <div>
              <label style={labelStyle} htmlFor={'property-field-' + "project_id"}>Associated Project</label>
              <select {...fieldValidationProps("project_id")}
                name="project_id"
                value={formData.project_id}
                onChange={handleInputChange}
                style={inputStyle}
              >
                <option value="">Standalone Property (No Project)</option>
                {availableProjects.filter((proj) =>
                  ['draft', 'published'].includes(proj.status) ||
                  String(proj.id) === originalProjectId
                ).map((proj) => (
                  <option
                    key={proj.id}
                    value={proj.id}
                    disabled={
                      proj.status === 'archived' &&
                      String(formData.project_id) !== String(proj.id)
                    }
                  >
                    {proj.name} — {proj.location} ({proj.status})
                  </option>
                ))}
              </select>
                {renderFieldError("project_id")}
            </div>

            <div>
              <label style={labelStyle} htmlFor={'property-field-' + "project_unit_type_id"}>Project Unit Type</label>
              <select {...fieldValidationProps("project_unit_type_id")}
                name="project_unit_type_id"
                value={formData.project_unit_type_id}
                onChange={handleInputChange}
                disabled={
                  !formData.project_id ||
                  selectedProjectUnitTypes.length === 0 ||
                  availableProjects.some(
                    (p) =>
                      String(p.id) === String(formData.project_id) &&
                      p.status === 'archived'
                  )
                }
                style={{
                  ...inputStyle,
                  backgroundColor:
                    !formData.project_id || selectedProjectUnitTypes.length === 0
                      ? '#f8fafc'
                      : '#ffffff',
                }}
              >
                <option value="">
                  {!formData.project_id
                    ? 'Select a project first'
                    : selectedProjectUnitTypes.length === 0
                    ? 'No unit types defined for this project'
                    : 'Select Unit Type (Optional)'}
                </option>
                {selectedProjectUnitTypes.map((ut) => (
                  <option key={ut.id} value={ut.id}>
                    {ut.name} ({ut.bedrooms ? `${ut.bedrooms} BHK, ` : ''}
                    {ut.area} {ut.area_unit})
                  </option>
                ))}
              </select>
                {renderFieldError("project_unit_type_id")}
            </div>
          </div>
        </div>

        {/* 5. Amenities */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Sparkles size={18} style={{ color: 'var(--color-yellow-primary)' }} />
              <h2 style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
                5. Amenities ({formData.amenity_ids.length} selected)
              </h2>
            </div>

            {amenities.length > 0 && (
              <div style={{ display: 'flex', gap: '0.65rem' }}>
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      amenity_ids: selectAllActiveAmenities(
                        amenities, prev.amenity_ids
                      ),
                    }))
                  }
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '0.76rem',
                    fontWeight: '700',
                    color: '#0284c7',
                    cursor: 'pointer',
                  }}
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, amenity_ids: [] }))}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '0.76rem',
                    fontWeight: '700',
                    color: '#64748b',
                    cursor: 'pointer',
                  }}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {initialLoading ? (
            <div style={{ color: '#64748b', fontSize: '0.85rem' }}>Loading amenities from MySQL...</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {Object.entries(amenitiesByCategory).map(([category, items]) => (
                <div key={category}>
                  <div style={{ fontSize: '0.74rem', fontWeight: '800', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.6rem' }}>
                    {category}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: '0.6rem' }}>
                    {items.map((amenity) => {
                      const isChecked = formData.amenity_ids.includes(Number(amenity.id));
                      return (
                        <label
                          key={amenity.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.55rem',
                            padding: '0.55rem 0.75rem',
                            borderRadius: '6px',
                            border: isChecked
                              ? '1px solid var(--color-brand-accent)'
                              : '1px solid var(--color-border)',
                            backgroundColor: isChecked
                              ? 'rgba(249, 179, 24, 0.12)'
                              : '#ffffff',
                            cursor: 'pointer',
                            fontSize: '0.83rem',
                            fontWeight: isChecked ? '700' : '500',
                            color: 'var(--color-black)',
                            transition: 'all 0.15s',
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleAmenity(amenity.id)}
                            style={{ accentColor: 'var(--color-brand-amber)' }}
                          />
                          <span>{masterOptionLabel(amenity)}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 6. Tags */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
            <TagIcon size={18} style={{ color: 'var(--color-yellow-primary)' }} />
            <h2 style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
              6. Property Tags ({formData.tag_ids.length} selected)
            </h2>
          </div>

          {availableTags.length === 0 ? (
            <div style={{ fontSize: '0.85rem', color: '#64748b' }}>No available tags.</div>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
              {availableTags.map((tag) => {
                const isSelected = formData.tag_ids.includes(Number(tag.id));
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => handleToggleTag(tag.id)}
                    style={{
                      padding: '0.45rem 0.9rem',
                      borderRadius: '100px',
                      border: isSelected
                        ? '1px solid var(--color-brand-accent)'
                        : '1px solid var(--color-border)',
                      backgroundColor: isSelected ? 'var(--color-brand-walnut)' : '#ffffff',
                      color: isSelected ? 'var(--color-brand-amber)' : 'var(--color-text-secondary)',
                      fontSize: '0.82rem',
                      fontWeight: '700',
                      cursor: 'pointer',
                      transition: 'all 0.15s',
                    }}
                  >
                    {isSelected ? '✓ ' : '+ '}
                    {masterOptionLabel(tag)}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 7. Listing Settings */}
        <div style={sectionCardStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '1.25rem', paddingBottom: '0.75rem', borderBottom: '1px solid #f1f5f9' }}>
            <Calendar size={18} style={{ color: 'var(--color-yellow-primary)' }} />
            <h2 style={{ fontSize: '1.08rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
              7. Listing Settings &amp; Schedule
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.15rem', marginBottom: '1.25rem' }}>
            <div>
              <label style={labelStyle} htmlFor={'property-field-' + "listing_date"}>Listing Date</label>
              <input {...fieldValidationProps("listing_date")}
                type="date"
                name="listing_date"
                value={formData.listing_date}
                onChange={handleInputChange}
                style={inputStyle}
              />
                {renderFieldError("listing_date")}
            </div>

            <div>
              <label style={labelStyle} htmlFor={'property-field-' + "possession_date"}>Possession Date</label>
              <input {...fieldValidationProps("possession_date")}
                type="date"
                name="possession_date"
                value={formData.possession_date}
                onChange={handleInputChange}
                style={inputStyle}
              />
                {renderFieldError("possession_date")}
            </div>

            <div>
              <label style={labelStyle} htmlFor={'property-field-' + "expires_at"}>Listing Expiry Date</label>
              <input {...fieldValidationProps("expires_at")}
                type="date"
                name="expires_at"
                value={formData.expires_at}
                onChange={handleInputChange}
                style={inputStyle}
              />
                {renderFieldError("expires_at")}
            </div>
          </div>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.85rem 1.15rem',
              backgroundColor: formData.is_featured ? 'rgba(249, 179, 24, 0.14)' : '#f8fafc',
              border: formData.is_featured
                ? '1px solid var(--color-brand-accent)'
                : '1px solid var(--color-border)',
              borderRadius: '8px',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              name="is_featured"
              checked={formData.is_featured}
              onChange={handleInputChange}
              style={{ width: '16px', height: '16px', accentColor: 'var(--color-brand-amber)' }}
            />
            <div>
              <div style={{ fontSize: '0.88rem', fontWeight: '800', color: 'var(--color-black-heading)' }}>
                Mark as Featured Property
              </div>
              <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                Featured listings are showcased prominently on the Dgate Homes homepage and highlighted with a gold badge.
              </div>
            </div>
          </label>
        </div>

        {/* 8. Property Media & Cloudinary Gallery */}
        {isEditMode ? (
          <div>
            <PropertyImageManager
              propertyId={id}
              initialImages={propertyMeta.images}
              onImagesChange={(updatedImages) =>
                setPropertyMeta((prev) => ({
                  ...prev,
                  images: updatedImages,
                }))
              }
            />

            <PropertyVideoManager
              propertyId={id}
              initialVideos={propertyMeta.videos}
              onVideosChange={(updatedVideos) =>
                setPropertyMeta((prev) => ({
                  ...prev,
                  videos: updatedVideos,
                }))
              }
            />
          </div>
        ) : (
          <div
            style={{
              ...sectionCardStyle,
              backgroundColor: '#f8fafc',
              borderStyle: 'dashed',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.55rem' }}>
              <ImageIcon size={18} style={{ color: 'var(--color-yellow-hover)' }} />
              <h2 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--color-black-heading)', margin: 0 }}>
                8. Property Media &amp; Cloudinary Gallery
              </h2>
            </div>

            <p style={{ color: '#475569', fontSize: '0.86rem', margin: 0, lineHeight: 1.5 }}>
              Click <strong>Create Property (Draft)</strong> below to generate this listing&apos;s ID first. You will be redirected immediately to the editor where you can upload multiple images to Cloudinary, set the cover photo, and sort the gallery.
            </p>
          </div>
        )}

        {/* Submit Footer Bar */}
        <div className="admin-property-actions">
          <Link
            to="/admin/properties"
            className="admin-property-cancel"
          >
            Cancel
          </Link>

          <PrimaryButton
            type="submit"
            icon={Save}
            className="admin-property-save"
            disabled={submitting || statusUpdating}
          >
            {submitting
              ? 'Saving Property...'
              : isEditMode
              ? 'Save Changes'
              : 'Create Property (Draft)'}
          </PrimaryButton>

          {isEditMode && (
            <PrimaryButton
              type="submit"
              value="continue-editing"
              variant="outline"
              className="admin-property-continue"
              disabled={submitting || statusUpdating}
            >
              Save &amp; Continue Editing
            </PrimaryButton>
          )}
        </div>
      </form>
    </div>
  );
}
