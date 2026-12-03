import React, { useEffect, useState } from 'react';
import { validateMasterData } from '../utils/masterDataValidation';
import '../styles/propertyFieldValidation.css';

export default function useMasterDataValidation(kind, modalOpen) {
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});

  useEffect(() => {
    setErrors({});
    setTouched({});
  }, [modalOpen]);

  const fieldId = name => 'master-field-' + kind + '-' + name;
  const errorId = name => fieldId(name) + '-error';

  function inspect(form) {
    const controls = Array.from(form.elements).filter(
      control =>
        control.dataset?.masterField === 'true' &&
        !control.disabled
    );

    const values = Object.fromEntries(
      controls.map(control => [control.name, control.value])
    );

    const validation = validateMasterData(kind, values);

    for (const control of controls) {
      if (
        control.validity &&
        !control.validity.valid &&
        !validation[control.name]
      ) {
        validation[control.name] =
          control.validationMessage ||
          'Please enter a valid value.';
      }
    }

    return { controls, validation };
  }

  function refresh(event, markTouched = false) {
    const control = event.target;

    if (
      control.dataset?.masterField !== 'true' ||
      !control.form
    ) return;

    if (markTouched) {
      setTouched(previous => ({
        ...previous,
        [control.name]: true
      }));
    }

    setErrors(inspect(control.form).validation);
  }

  function submit(event, originalSubmit) {
    event.preventDefault();

    const { controls, validation } =
      inspect(event.currentTarget);

    setErrors(validation);

    setTouched(
      Object.fromEntries(
        controls.map(control => [control.name, true])
      )
    );

    const firstInvalid = controls.find(
      control => validation[control.name]
    );

    if (Object.keys(validation).length) {
      firstInvalid?.focus();
      firstInvalid?.scrollIntoView({ block: 'nearest' });
      return;
    }

    return originalSubmit(event);
  }

  function visibleError(name) {
    return touched[name] ? errors[name] : '';
  }

  return {
    fieldId,

    submit,

    onBlur: event => refresh(event, true),

    onChangeCapture: event => refresh(event),

    onInvalidCapture: event => refresh(event, true),

    props: name => ({
      id: fieldId(name),
      name,
      'data-master-field': 'true',
      'aria-invalid': Boolean(visibleError(name)),
      'aria-describedby': visibleError(name)
        ? errorId(name)
        : undefined
    }),

    error: name => visibleError(name) ? (
      <div
        id={errorId(name)}
        className="property-field-error"
        role="alert"
      >
        {visibleError(name)}
      </div>
    ) : null
  };
}
