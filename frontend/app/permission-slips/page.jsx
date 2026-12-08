'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Header from '@/components/Header';
import Sidebar from '@/components/Sidebar';
import StatusBadge from '@/components/StatusBadge';
import LoadingState from '@/components/LoadingState';
import EmptyState from '@/components/EmptyState';
import { api } from '@/lib/api';
import { validateSlipFile, formatCameraError } from '@/lib/slipValidation';
import Link from 'next/link';

export default function PermissionSlipsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState('list'); // 'list' or 'submit'
  const [slips, setSlips] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [resources, setResources] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Form State
  const [referenceNumber, setReferenceNumber] = useState('');
  const [resourceId, setResourceId] = useState('');
  const [department, setDepartment] = useState('');
  const [purpose, setPurpose] = useState('');
  const [startDateTime, setStartDateTime] = useState('');
  const [endDateTime, setEndDateTime] = useState('');
  const [issuingAuthorityName, setIssuingAuthorityName] = useState('');
  const [issuingAuthorityDesignation, setIssuingAuthorityDesignation] = useState('');
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [documentFile, setDocumentFile] = useState(null);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Camera Capture State
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [capturedPreviewUrl, setCapturedPreviewUrl] = useState(null);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  // Modal State
  const [selectedSlip, setSelectedSlip] = useState(null);

  const stopCameraTracks = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopCameraTracks();
    };
  }, [stopCameraTracks]);

  useEffect(() => {
    return () => {
      if (capturedPreviewUrl) URL.revokeObjectURL(capturedPreviewUrl);
    };
  }, [capturedPreviewUrl]);

  useEffect(() => {
    return () => {
      if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
    };
  }, [selectedPreviewUrl]);

  const startCameraStream = async () => {
    setCameraError(null);
    setCameraOpen(true);
    setCapturedBlob(null);
    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
      setCapturedPreviewUrl(null);
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not supported in this browser or requires HTTPS. Please upload a document file instead.');
      return;
    }

    setCameraLoading(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      setCameraError(formatCameraError(err));
      stopCameraTracks();
    } finally {
      setCameraLoading(false);
    }
  };

  useEffect(() => {
    if (cameraOpen && streamRef.current && videoRef.current && !capturedPreviewUrl) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraOpen, capturedPreviewUrl]);

  const handleCloseCamera = () => {
    stopCameraTracks();
    setCameraOpen(false);
    setCameraError(null);
    setCapturedBlob(null);
    if (capturedPreviewUrl) {
      URL.revokeObjectURL(capturedPreviewUrl);
      setCapturedPreviewUrl(null);
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const width = video.videoWidth || 1280;
    const height = video.videoHeight || 720;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCameraError('Could not capture photo from camera feed. Please try again.');
          return;
        }
        const checkFile = new File([blob], 'permission_slip_photo.jpg', { type: 'image/jpeg' });
        const check = validateSlipFile(checkFile);
        if (!check.valid) {
          setCameraError(check.error);
          return;
        }
        stopCameraTracks();
        const url = URL.createObjectURL(blob);
        setCapturedBlob(blob);
        setCapturedPreviewUrl(url);
      },
      'image/jpeg',
      0.92
    );
  };

  const handleConfirmCapturedPhoto = () => {
    if (!capturedBlob) return;
    const file = new File([capturedBlob], `permission_slip_${Date.now()}.jpg`, { type: 'image/jpeg' });
    const check = validateSlipFile(file);
    if (!check.valid) {
      setFeedback({ type: 'error', message: check.error });
      return;
    }
    if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
    setDocumentFile(file);
    setSelectedPreviewUrl(URL.createObjectURL(file));
    handleCloseCamera();
    setFeedback({
      type: 'success',
      message: 'Photo captured and attached. Complete the details and click "Submit Permission Slip" to upload.',
    });
  };

  const handleFileInputChange = (file) => {
    if (!file) {
      setDocumentFile(null);
      if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
      setSelectedPreviewUrl(null);
      return;
    }
    const check = validateSlipFile(file);
    if (!check.valid) {
      setFeedback({ type: 'error', message: check.error });
      setDocumentFile(null);
      return;
    }
    setFeedback(null);
    setDocumentFile(file);
    if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
    if (file.type && file.type.startsWith('image/')) {
      setSelectedPreviewUrl(URL.createObjectURL(file));
    } else {
      setSelectedPreviewUrl(null);
    }
  };

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login');
    }
  }, [user, authLoading, router]);

  useEffect(() => {
    if (user) {
      setDepartment(user.department || '');
    }
  }, [user]);

  const fetchResources = useCallback(async () => {
    try {
      const data = await api.resources.list();
      setResources(Array.isArray(data) ? data : data.results || []);
    } catch {
      // Ignored
    }
  }, []);

  const fetchSlips = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.permissionSlips.list();
      setSlips(data);
    } catch (err) {
      setError(err.message || 'Failed to fetch permission slips.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      fetchResources();
      fetchSlips();
    }
  }, [user, fetchResources, fetchSlips]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    const fileCheck = validateSlipFile(documentFile);
    if (!fileCheck.valid) {
      setFeedback({ type: 'error', message: fileCheck.error });
      setSubmitting(false);
      return;
    }

    if (new Date(endDateTime) <= new Date(startDateTime)) {
      setFeedback({ type: 'error', message: 'Allocation end date & time must be strictly after start date & time.' });
      setSubmitting(false);
      return;
    }

    try {
      const formData = new FormData();
      formData.append('reference_number', referenceNumber.trim());
      formData.append('resource', resourceId);
      formData.append('department', department.trim());
      formData.append('purpose', purpose.trim());
      formData.append('start_datetime', new Date(startDateTime).toISOString());
      formData.append('end_datetime', new Date(endDateTime).toISOString());
      formData.append('issuing_authority_name', issuingAuthorityName.trim());
      formData.append('issuing_authority_designation', issuingAuthorityDesignation.trim());
      formData.append('issue_date', issueDate);
      formData.append('uploaded_document', documentFile);

      await api.permissionSlips.create(formData);
      setFeedback({
        type: 'success',
        message: `Permission Slip [${referenceNumber}] submitted successfully for university administrative verification.`
      });

      // Reset form
      setReferenceNumber('');
      setResourceId('');
      setPurpose('');
      setStartDateTime('');
      setEndDateTime('');
      setIssuingAuthorityName('');
      setIssuingAuthorityDesignation('');
      setDocumentFile(null);
      if (selectedPreviewUrl) URL.revokeObjectURL(selectedPreviewUrl);
      setSelectedPreviewUrl(null);
      handleCloseCamera();
      setActiveTab('list');
      fetchSlips();
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to submit permission slip.' });
    } finally {
      setSubmitting(false);
    }
  };

  const isVerifierRole = user && ['dept_head', 'facility_mgr', 'admin'].includes(user.role);

  if (authLoading) return <LoadingState />;

  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      <div className="flex flex-1">
        <Sidebar />
        <main className="flex-1 p-6 md:p-8 space-y-6 max-w-7xl mx-auto w-full">
          {/* Header */}
          <div className="glass-dark rounded-3xl p-6 text-white flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-bold text-white tracking-tight">
                  Official University Permission Slips
                </h1>
                <span className="text-xs bg-purple-500/25 text-purple-200 border border-purple-400/40 px-2.5 py-0.5 rounded-full font-medium">
                  Verified Allocation
                </span>
              </div>
              <p className="text-xs md:text-sm text-white/70 mt-1">
                Submit official paper permissions, track verification progress, and secure priority allocated rooms.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {isVerifierRole && (
                <Link
                  href="/permission-slips/verify"
                  className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition shadow flex items-center gap-1.5"
                >
                  <span>Verification Dashboard</span>
                  <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded font-mono">Admin</span>
                </Link>
              )}
              <button
                onClick={() => setActiveTab(activeTab === 'list' ? 'submit' : 'list')}
                className="bg-gradient-to-r from-[#FF7B3D] via-[#F58220] to-[#FFA048] hover:opacity-95 text-white text-xs font-semibold px-4 py-2.5 rounded-xl transition shadow cursor-pointer"
              >
                {activeTab === 'list' ? '+ Submit Permission Slip' : '← View Submitted Slips'}
              </button>
            </div>
          </div>

          {/* Feedback Banner */}
          {feedback && (
            <div
              className={`p-4 rounded-2xl border backdrop-blur-md flex items-center justify-between text-xs font-semibold ${
                feedback.type === 'success'
                  ? 'bg-emerald-50/90 border-emerald-300 text-emerald-900'
                  : 'bg-rose-50/90 border-rose-300 text-rose-800'
              }`}
            >
              <span>{feedback.message}</span>
              <button onClick={() => setFeedback(null)} className="text-xs underline ml-4 hover:opacity-80 cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'submit' ? (
            /* Submission Form */
            <div className="glass-panel rounded-3xl p-6 md:p-8 max-w-4xl mx-auto space-y-6">
              <div className="border-b border-black/5 pb-4">
                <h2 className="text-lg font-bold text-[#111111]">Submit Official Permission Slip</h2>
                <p className="text-xs text-[#6B6B6B] mt-0.5">
                  Attach signed university documentation for classroom, laboratory, or hall allocation.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Official Reference Number *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. UNIV/2026/CS/401"
                      value={referenceNumber}
                      onChange={(e) => setReferenceNumber(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] placeholder-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Target Resource / Facility *
                    </label>
                    <select
                      required
                      value={resourceId}
                      onChange={(e) => setResourceId(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    >
                      <option value="">Select Resource...</option>
                      {resources.map((res) => (
                        <option key={res.id} value={res.id}>
                          {res.name} ({res.location || 'Campus'})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Requesting Department *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Computer Science & Engineering"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] placeholder-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Permission Issue Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Issuing Authority Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Dr. H. S. Sharma"
                      value={issuingAuthorityName}
                      onChange={(e) => setIssuingAuthorityName(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] placeholder-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Issuing Authority Designation *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Dean of Academic Affairs / Registrar"
                      value={issuingAuthorityDesignation}
                      onChange={(e) => setIssuingAuthorityDesignation(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] placeholder-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Allocation Start Date & Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={startDateTime}
                      onChange={(e) => setStartDateTime(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                      Allocation End Date & Time *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={endDateTime}
                      onChange={(e) => setEndDateTime(e.target.value)}
                      className="w-full bg-white/75 border border-white/95 rounded-xl px-3.5 py-2.5 text-xs text-[#111111] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#111111] mb-1.5">
                    Official Purpose & Event Description *
                  </label>
                  <textarea
                    required
                    rows={3}
                    placeholder="Describe the academic event, guest lecture, examination, or administrative session..."
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    className="w-full bg-white/75 border border-white/95 rounded-xl p-3 text-xs text-[#111111] placeholder-[#94A3B8] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#F58220] shadow-2xs"
                  />
                </div>

                <div className="space-y-3">
                  <label className="block text-xs font-semibold text-[#111111]">
                    Scanned or Photographed Permission Slip Document (PDF, JPG, PNG &le; 10MB) *
                  </label>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => handleFileInputChange(e.target.files[0] || null)}
                      className="flex-1 bg-white/75 border border-white/95 rounded-xl p-2.5 text-xs text-[#111111] file:mr-4 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#F58220] file:text-white hover:file:bg-[#D96A0B]"
                      id="slip-file-input"
                    />
                    <button
                      type="button"
                      onClick={startCameraStream}
                      className="px-4 py-2.5 bg-[#111111] hover:bg-[#222222] text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 shrink-0 shadow-xs transition cursor-pointer"
                      id="open-camera-btn"
                    >
                      <svg className="w-4 h-4 text-[#F58220]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      <span>Take Photo / Open Camera</span>
                    </button>
                  </div>

                  {/* Live Camera Capture Workspace */}
                  {cameraOpen && (
                    <div className="p-4 rounded-2xl bg-[#111111] text-white space-y-3 border border-[#F58220]/40" id="camera-capture-panel">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#F58220]">
                          {capturedPreviewUrl ? 'Captured Permission Slip Preview' : 'Live Camera Preview'}
                        </span>
                        <button
                          type="button"
                          onClick={handleCloseCamera}
                          className="text-xs text-white/75 hover:text-white underline cursor-pointer"
                          id="close-camera-btn"
                        >
                          Close Camera
                        </button>
                      </div>

                      {cameraError ? (
                        <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-xs text-rose-200">
                          {cameraError}
                        </div>
                      ) : capturedPreviewUrl ? (
                        <div className="space-y-3">
                          <img
                            src={capturedPreviewUrl}
                            alt="Captured permission slip preview"
                            className="w-full max-h-72 object-contain rounded-xl border border-white/20 bg-black"
                            id="captured-photo-preview"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={startCameraStream}
                              className="px-3.5 py-2 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-semibold cursor-pointer"
                              id="retake-photo-btn"
                            >
                              Retake Photo
                            </button>
                            <button
                              type="button"
                              onClick={handleConfirmCapturedPhoto}
                              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold cursor-pointer"
                              id="confirm-photo-btn"
                            >
                              Use This Photo
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {cameraLoading && (
                            <div className="text-xs text-white/70 text-center py-4">Requesting camera permission...</div>
                          )}
                          <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-full max-h-72 rounded-xl border border-white/20 bg-black object-cover"
                            id="camera-video-preview"
                          />
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={handleCapturePhoto}
                              disabled={cameraLoading}
                              className="px-4 py-2 bg-[#F58220] hover:bg-[#D96A0B] disabled:opacity-50 text-white rounded-xl text-xs font-bold cursor-pointer"
                              id="capture-photo-btn"
                            >
                              Capture Photo
                            </button>
                          </div>
                        </div>
                      )}
                      <canvas ref={canvasRef} className="hidden" />
                    </div>
                  )}

                  {/* Selected Document Preview */}
                  {documentFile && !cameraOpen && (
                    <div className="p-3 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {selectedPreviewUrl && (
                          <img
                            src={selectedPreviewUrl}
                            alt="Selected permission slip"
                            className="w-12 h-12 rounded-lg object-cover border border-emerald-300 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-emerald-900 truncate">{documentFile.name}</div>
                          <div className="text-[11px] text-emerald-700">
                            Ready for upload ({(documentFile.size / 1024).toFixed(1)} KB)
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleFileInputChange(null)}
                        className="text-xs text-rose-700 hover:underline font-semibold shrink-0 cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  )}

                  <p className="text-[11px] text-[#6B6B6B]">
                    Upload or photograph the official signed order slip. Submissions remain unverified until reviewed by an authorized university official.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-black/5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('list')}
                    className="px-4 py-2 bg-white/70 hover:bg-white text-[#111111] border border-[#111111]/20 text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 bg-gradient-to-r from-[#FF7B3D] via-[#F58220] to-[#FFA048] hover:opacity-95 disabled:opacity-50 text-white text-xs font-bold rounded-xl transition shadow-md cursor-pointer"
                  >
                    {submitting ? 'Submitting Document...' : 'Submit Permission Slip'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Submissions List */
            <div className="space-y-4">
              <div className="glass-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <span className="text-xs font-semibold text-[#111111]">
                  Permission Slip Submissions ({slips.length})
                </span>
                <div className="relative w-full sm:w-72">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search username, reference #, or slip ID..."
                    className="w-full pl-3 pr-8 py-2 bg-white/80 border border-[#E5E5E5] rounded-xl text-xs text-[#111111] placeholder-[#6B6B6B] focus:outline-none focus:ring-2 focus:ring-[#F58220]"
                    id="slips-search-input"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-2 text-[#6B6B6B] hover:text-[#111111] text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
              {(() => {
                const filteredSlips = slips.filter((s) => {
                  if (!searchQuery.trim()) return true;
                  const q = searchQuery.trim().toLowerCase();
                  const qNoHash = q.replace(/^#/, '');
                  return (
                    String(s.id) === qNoHash
                    || `#${s.id}`.includes(q)
                    || (s.reference_number || '').toLowerCase().includes(q)
                    || (s.requester_username || '').toLowerCase().includes(q)
                    || (s.requester_name || '').toLowerCase().includes(q)
                    || (s.resource_name || '').toLowerCase().includes(q)
                    || (s.purpose || '').toLowerCase().includes(q)
                  );
                });
                return loading ? (
                <div className="glass-panel rounded-3xl p-12 text-center text-[#6B6B6B] text-xs">Loading permission slips...</div>
              ) : error ? (
                <div className="p-6 bg-rose-50/90 border border-rose-300 rounded-2xl text-rose-800 text-sm">
                  {error}
                </div>
              ) : filteredSlips.length === 0 ? (
                <EmptyState
                  title={slips.length === 0 ? "No Permission Slips Submitted" : "No Matching Permission Slips"}
                  description={slips.length === 0 ? "You have not submitted any official university permission slips yet." : "No permission slips match your search query."}
                />
              ) : (
                <div className="glass-panel rounded-3xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-[#4B5563]">
                      <thead className="bg-white/60 text-[#111111] uppercase font-bold text-[11px] border-b border-black/5">
                        <tr>
                          <th className="px-4 py-3.5">Reference #</th>
                          <th className="px-4 py-3.5">Resource / Facility</th>
                          <th className="px-4 py-3.5">Department</th>
                          <th className="px-4 py-3.5">Schedule Time</th>
                          <th className="px-4 py-3.5">Issuing Authority</th>
                          <th className="px-4 py-3.5">Verification Status</th>
                          <th className="px-4 py-3.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-black/5 font-normal">
                        {filteredSlips.map((slip) => {
                          const getBadgeColor = (st) => {
                            switch (st) {
                              case 'allocated': return 'bg-emerald-50 text-emerald-800 border-emerald-300';
                              case 'verified': return 'bg-purple-50 text-purple-800 border-purple-300';
                              case 'under_review': return 'bg-amber-50 text-amber-800 border-amber-300';
                              case 'rejected': return 'bg-rose-50 text-rose-800 border-rose-300';
                              case 'cancelled': return 'bg-neutral-100 text-neutral-600 border-neutral-300';
                              default: return 'bg-blue-50 text-blue-800 border-blue-300';
                            }
                          };

                          return (
                            <tr key={slip.id} className="hover:bg-white/60 transition">
                              <td className="px-4 py-3.5 font-mono text-[#111111] font-semibold">
                                {slip.reference_number}
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="font-semibold text-[#111111]">{slip.resource_name}</div>
                                <div className="text-[11px] text-[#6B6B6B]">{slip.resource_location}</div>
                              </td>
                              <td className="px-4 py-3.5 text-[#4B5563]">
                                {slip.department}
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="text-[#111111] font-medium">
                                  {new Date(slip.start_datetime).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                                </div>
                                <div className="text-[11px] text-[#6B6B6B]">
                                  {new Date(slip.start_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} – {new Date(slip.end_datetime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </div>
                              </td>
                              <td className="px-4 py-3.5">
                                <div className="text-[#111111] font-medium">{slip.issuing_authority_name}</div>
                                <div className="text-[11px] text-[#6B6B6B]">{slip.issuing_authority_designation}</div>
                              </td>
                              <td className="px-4 py-3.5">
                                <span className={`text-[10px] px-2.5 py-0.5 rounded-full border font-semibold ${getBadgeColor(slip.verification_status)}`}>
                                  {slip.status_display}
                                </span>
                              </td>
                              <td className="px-4 py-3.5 text-right space-x-2">
                                <button
                                  onClick={() => setSelectedSlip(slip)}
                                  className="text-xs bg-white/80 hover:bg-white text-[#111111] border border-black/10 font-semibold px-3 py-1.5 rounded-xl transition cursor-pointer"
                                >
                                  Details & Audit
                                </button>
                                {slip.document_url && (
                                  <a
                                    href={slip.document_url}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-xs font-semibold text-[#F58220] hover:underline"
                                  >
                                    View Slip
                                  </a>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
              })()}
            </div>
          )}

          {/* Details & Audit Trail Modal */}
          {selectedSlip && (
            <div className="fixed inset-0 z-50 bg-[#111111]/60 backdrop-blur-md flex items-center justify-center p-4">
              <div className="bg-white/92 backdrop-blur-2xl border border-white/95 rounded-3xl max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-2xl">
                <div className="flex items-center justify-between border-b border-black/5 pb-4">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-[#F58220] tracking-wider font-semibold">
                      Permission Slip Details
                    </span>
                    <h3 className="text-lg font-bold text-[#111111] mt-0.5">
                      {selectedSlip.reference_number}
                    </h3>
                  </div>
                  <button
                    onClick={() => setSelectedSlip(null)}
                    aria-label="Close modal"
                    className="text-[#6B6B6B] hover:text-[#111111] text-lg font-mono cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-[#6B6B6B] block">Resource:</span>
                    <span className="font-semibold text-[#111111]">{selectedSlip.resource_name}</span>
                  </div>
                  <div>
                    <span className="text-[#6B6B6B] block">Department:</span>
                    <span className="text-[#111111]">{selectedSlip.department}</span>
                  </div>
                  <div>
                    <span className="text-[#6B6B6B] block">Schedule:</span>
                    <span className="text-[#111111] font-mono">
                      {new Date(selectedSlip.start_datetime).toLocaleString()} – {new Date(selectedSlip.end_datetime).toLocaleTimeString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6B6B6B] block">Issuing Authority:</span>
                    <span className="text-[#111111]">
                      {selectedSlip.issuing_authority_name} ({selectedSlip.issuing_authority_designation})
                    </span>
                  </div>
                  <div>
                    <span className="text-[#6B6B6B] block">Verification Status:</span>
                    <span className="font-semibold text-purple-700 capitalize">{selectedSlip.status_display}</span>
                  </div>
                  <div>
                    <span className="text-[#6B6B6B] block">Verified By:</span>
                    <span className="text-[#111111]">{selectedSlip.verified_by_name || 'Pending Review'}</span>
                  </div>
                </div>

                <div className="text-xs glass-panel-soft p-3.5 rounded-2xl">
                  <span className="text-[#6B6B6B] block mb-1">Official Purpose:</span>
                  <p className="text-[#111111] italic">{selectedSlip.purpose}</p>
                </div>

                {selectedSlip.conflict_override_reason && (
                  <div className="text-xs bg-purple-50 p-3.5 rounded-2xl border border-purple-200">
                    <span className="text-purple-800 font-bold block mb-1">Displacement Justification:</span>
                    <p className="text-purple-900">{selectedSlip.conflict_override_reason}</p>
                  </div>
                )}

                {/* Audit Trail Timeline */}
                <div className="space-y-3 pt-2 border-t border-black/5">
                  <h4 className="text-xs font-bold uppercase text-[#6B6B6B] tracking-wider">
                    Immutable Audit Trail
                  </h4>
                  {selectedSlip.audit_logs && selectedSlip.audit_logs.length > 0 ? (
                    <div className="space-y-2">
                      {selectedSlip.audit_logs.map((log) => (
                        <div
                          key={log.id}
                          className="text-[11px] glass-panel-soft p-2.5 rounded-xl flex items-start justify-between"
                        >
                          <div>
                            <span className="font-semibold text-[#F58220] uppercase">{log.action}</span>
                            <span className="text-[#6B6B6B] ml-2">by {log.performed_by_name}</span>
                            {log.notes && <div className="text-[#111111] mt-1">{log.notes}</div>}
                          </div>
                          <span className="text-[#6B6B6B] font-mono shrink-0 ml-4">
                            {new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[#6B6B6B] text-xs italic">No audit records available.</div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-black/5">
                  {selectedSlip.document_url && (
                    <a
                      href={selectedSlip.document_url}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold rounded-xl transition"
                    >
                      Download Attached Document
                    </a>
                  )}
                  <button
                    onClick={() => setSelectedSlip(null)}
                    className="px-4 py-2 bg-white hover:bg-[#F5F5F5] text-[#111111] border border-black/15 text-xs font-semibold rounded-xl transition cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
