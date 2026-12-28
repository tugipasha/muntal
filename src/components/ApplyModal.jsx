import React, { useState, useEffect, useRef } from 'react';
import { TRACK_CONFIGS } from '../apply.js';
import { submitApplication, buildApplicationPayload } from '../api.js';
import { attachFocusTrap } from '../utils/focusTrap.js';

const AUTOCOMPLETE_MAP = {
  name_surname: 'name',
  full_name: 'name',
  head_delegate_full_name: 'name',
  email: 'email',
  head_delegate_email: 'email',
  phone: 'tel',
  head_delegate_phone: 'tel',
  date_of_birth: 'bday',
  head_delegate_date_of_birth: 'bday',
  birthday: 'bday',
  school: 'organization',
  school_name: 'organization',
};

export default function ApplyModal({ isOpen, trackKey = 'delegate', initialCommittee = '', onClose }) {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [formData, setFormData] = useState({});
  const [errorMessage, setErrorMessage] = useState('');
  const [invalidFieldId, setInvalidFieldId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [receiptInfo, setReceiptInfo] = useState({ trackTitle: '' });

  const containerRef = useRef(null);
  const closeBtnRef = useRef(null);
  const scrollContainerRef = useRef(null);

  const activeTrackKey = TRACK_CONFIGS[trackKey] ? trackKey : 'delegate';
  const config = TRACK_CONFIGS[activeTrackKey];
  const totalSteps = config.steps.length;
  const currentStep = config.steps[currentStepIndex];

  // Reset or initialize state when opening
  useEffect(() => {
    if (isOpen) {
      setCurrentStepIndex(0);
      setIsSubmitted(false);
      setErrorMessage('');
      setInvalidFieldId('');
      const initialData = {};
      if (initialCommittee) {
        initialData.first_committee_preference = initialCommittee;
      }
      setFormData(initialData);
    }
  }, [isOpen, trackKey, initialCommittee]);

  // Trap focus and close on Escape while modal is open
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const releaseTrap = attachFocusTrap(containerRef.current, closeBtnRef.current);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      releaseTrap();
    };
  }, [isOpen, isSubmitting, onClose]);

  const handleInputChange = (fieldId, val) => {
    setFormData((prev) => ({ ...prev, [fieldId]: val }));
    if (errorMessage) setErrorMessage('');
    if (invalidFieldId === fieldId) setInvalidFieldId('');
  };

  const flagInvalidField = (fieldId, message) => {
    setInvalidFieldId(fieldId);
    setErrorMessage(message);
    const el = document.getElementById(`field-${fieldId}`);
    if (el) el.focus();
  };

  const validateCurrentStep = () => {
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    for (const field of currentStep.fields) {
      const val = (formData[field.id] || '').trim();

      if (field.required && !val) {
        flagInvalidField(field.id, `Please complete the required field: "${field.label}"`);
        return false;
      }

      if (field.type === 'email' && val) {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
        if (!emailRegex.test(val)) {
          flagInvalidField(field.id, `Please enter a valid email address for "${field.label}"`);
          return false;
        }
      }

      if (field.type === 'tel' && val) {
        const digits = val.replace(/\D/g, '');
        if (digits.length < 7 || digits.length > 15 || !/^[+\d\s().-]+$/.test(val)) {
          flagInvalidField(field.id, `Please enter a valid phone number for "${field.label}"`);
          return false;
        }
      }

      if (field.type === 'date' && val) {
        const dateObj = new Date(val);
        if (isNaN(dateObj.getTime()) || dateObj > today || dateObj.getFullYear() < 1940) {
          flagInvalidField(field.id, `Please select a valid date for "${field.label}"`);
          return false;
        }
      }
    }

    setInvalidFieldId('');
    setErrorMessage('');
    return true;
  };

  const handleNext = () => {
    if (isSubmitting) return;
    if (!validateCurrentStep()) return;
    if (currentStepIndex < totalSteps - 1) {
      setCurrentStepIndex((prev) => prev + 1);
      if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    }
  };

  const handlePrev = () => {
    if (isSubmitting) return;
    if (currentStepIndex > 0) {
      setCurrentStepIndex((prev) => prev - 1);
      setErrorMessage('');
      setInvalidFieldId('');
      if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
    }
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    if (!validateCurrentStep()) return;

    if (currentStepIndex < totalSteps - 1) {
      handleNext();
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');

    try {
      const payload = buildApplicationPayload(activeTrackKey, formData);
      const result = await submitApplication(payload);

      if (!result || result.success === false) {
        throw new Error(result?.message || 'Submission could not be completed.');
      }

      setReceiptInfo({ trackTitle: config.title });
      setFormData({});
      setIsSubmitted(true);
    } catch (err) {
      setErrorMessage(
        err instanceof Error && err.message
          ? err.message
          : 'Something went wrong while submitting your application. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const pct = ((currentStepIndex + 1) / totalSteps) * 100;

  return (
    <div
      className="apply-modal is-open"
      id="apply-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="apply-modal-title"
      data-lenis-prevent="true"
    >
      <div
        className="apply-modal__backdrop"
        aria-hidden="true"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      ></div>

      <div
        className="apply-modal__container"
        ref={containerRef}
        data-lenis-prevent="true"
      >
        {/* Modal Header */}
        <div className="apply-modal__header">
          <div className="apply-modal__meta">
            <span className="apply-modal__tag" id="apply-modal-tag">{config.tag}</span>
            <h2 className="apply-modal__title" id="apply-modal-title">{config.title}</h2>
          </div>
          <button
            type="button"
            className="apply-modal__close-btn"
            id="apply-modal-close"
            ref={closeBtnRef}
            aria-label="Close application modal"
            disabled={isSubmitting}
            onClick={() => {
              if (!isSubmitting) onClose();
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {/* Progress Meter */}
        <div className="apply-progress-meter">
          <div className="apply-progress-track" aria-hidden="true">
            <div className="apply-progress-fill" id="apply-progress-bar" style={{ width: `${pct}%` }}></div>
          </div>
          <div className="apply-progress-labels">
            <span className="apply-progress-step" id="apply-step-indicator" aria-live="polite">
              Step {currentStepIndex + 1} of {totalSteps}
            </span>
            <span className="apply-progress-badge">CONFIDENTIAL DOSSIER</span>
          </div>
        </div>

        {/* Form Content Body */}
        <div className="apply-modal__scrollable" ref={scrollContainerRef} data-lenis-prevent="true">
          {!isSubmitted ? (
            <form className="apply-form-view" id="apply-form-view" onSubmit={handleSubmit} noValidate>
              <div className="apply-step-heading">
                <h3 className="apply-step-title" id="apply-step-title">{currentStep.title}</h3>
                <p className="apply-step-subtitle" id="apply-step-subtitle">{currentStep.subtitle}</p>
              </div>

              {/* Error Alert Box */}
              {errorMessage && (
                <div className="apply-error-alert" id="apply-error-alert" role="alert" aria-live="assertive">
                  {errorMessage}
                </div>
              )}

              {/* Dynamic Form Controls */}
              <div className="apply-form-body" id="apply-form-body">
                {currentStep.fields.map((field) => {
                  const val = formData[field.id] || '';
                  const isInvalid = invalidFieldId === field.id;
                  const describedBy = [
                    field.hint ? `hint-${field.id}` : '',
                    isInvalid ? 'apply-error-alert' : '',
                  ]
                    .filter(Boolean)
                    .join(' ') || undefined;
                  const autoComplete = AUTOCOMPLETE_MAP[field.id];

                  return (
                    <div className="apply-field-group" key={field.id}>
                      <div className="apply-field-header">
                        <label htmlFor={`field-${field.id}`} className="apply-label">
                          {field.label}
                          {field.required ? (
                            <span className="apply-required" aria-hidden="true">*</span>
                          ) : (
                            <span className="apply-optional">(Optional)</span>
                          )}
                        </label>
                      </div>

                      {field.type === 'select' ? (
                        <div className="apply-select-wrapper">
                          <select
                            className={`apply-control apply-control--select${isInvalid ? ' is-invalid' : ''}`}
                            id={`field-${field.id}`}
                            value={val}
                            onChange={(e) => handleInputChange(field.id, e.target.value)}
                            required={field.required}
                            aria-invalid={isInvalid || undefined}
                            aria-describedby={describedBy}
                          >
                            {field.options?.map((opt, oIdx) => (
                              <option key={oIdx} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <div className="apply-select-arrow" aria-hidden="true">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <polyline points="6 9 12 15 18 9"></polyline>
                            </svg>
                          </div>
                        </div>
                      ) : field.type === 'textarea' ? (
                        <textarea
                          className={`apply-control apply-control--textarea${isInvalid ? ' is-invalid' : ''}`}
                          id={`field-${field.id}`}
                          rows={4}
                          maxLength={4000}
                          placeholder={field.placeholder || ''}
                          value={val}
                          onChange={(e) => handleInputChange(field.id, e.target.value)}
                          required={field.required}
                          aria-invalid={isInvalid || undefined}
                          aria-describedby={describedBy}
                        />
                      ) : (
                        <input
                          type={field.type}
                          className={`apply-control apply-control--input${isInvalid ? ' is-invalid' : ''}`}
                          id={`field-${field.id}`}
                          maxLength={field.type === 'tel' ? 50 : field.id === 'id_address' ? 100 : field.type === 'date' ? undefined : 200}
                          max={field.type === 'date' ? new Date().toISOString().split('T')[0] : undefined}
                          autoComplete={autoComplete}
                          placeholder={field.placeholder || ''}
                          value={val}
                          onChange={(e) => handleInputChange(field.id, e.target.value)}
                          required={field.required}
                          aria-invalid={isInvalid || undefined}
                          aria-describedby={describedBy}
                        />
                      )}

                      {field.hint && (
                        <p className="apply-hint" id={`hint-${field.id}`}>
                          {field.hint}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Form Navigation Controls */}
              <div className="apply-nav-controls">
                <button
                  type="button"
                  className="apply-btn apply-btn--prev"
                  id="apply-btn-prev"
                  style={{ visibility: currentStepIndex > 0 ? 'visible' : 'hidden' }}
                  disabled={isSubmitting}
                  onClick={handlePrev}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                  Previous Step
                </button>

                <div className="apply-nav-controls__right">
                  {currentStepIndex < totalSteps - 1 ? (
                    <button
                      type="submit"
                      className="apply-btn apply-btn--next"
                      id="apply-btn-next"
                      disabled={isSubmitting}
                    >
                      Next Step
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <polyline points="9 18 15 12 9 6"></polyline>
                      </svg>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className={`apply-btn apply-btn--submit ${isSubmitting ? 'is-loading' : ''}`}
                      id="apply-btn-submit"
                      disabled={isSubmitting}
                    >
                      {isSubmitting ? (
                        <>
                          <span className="apply-btn__spinner" aria-hidden="true"></span>
                          Submitting Application...
                        </>
                      ) : (
                        <>
                          Submit Application
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                            <polyline points="20 6 9 17 4 12"></polyline>
                          </svg>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </form>
          ) : (
            <div className="apply-success-view" id="apply-success-view" aria-live="polite">
              <div className="apply-success-seal" aria-hidden="true">
                <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#dfb96c" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
                  <polyline points="22 4 12 14.01 9 11.01"></polyline>
                </svg>
              </div>
              <span className="apply-success-tag">DOSSIER REGISTERED</span>
              <h3 className="apply-success-title">Application Submitted</h3>
              <p className="apply-success-desc" id="apply-success-desc">
                Application submitted successfully. Thank you for applying to MUNTAL. The Secretariat will review your application.
              </p>

              <div className="apply-receipt-card">
                <div className="apply-receipt-row">
                  <span className="apply-receipt-label">Application Track</span>
                  <span className="apply-receipt-val" id="apply-receipt-track">
                    {receiptInfo.trackTitle}
                  </span>
                </div>
                <div className="apply-receipt-row">
                  <span className="apply-receipt-label">Review Status</span>
                  <span className="apply-receipt-val apply-receipt-val--status">
                    Under Rolling Review
                  </span>
                </div>
              </div>

              <div className="apply-success-actions">
                <button
                  type="button"
                  className="apply-btn apply-btn--done"
                  id="apply-success-close"
                  onClick={onClose}
                >
                  Return to Conference Site
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
