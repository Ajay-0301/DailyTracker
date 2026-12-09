import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { aiApi, squadsApi } from '../api/client';
import type { AiChatMessage, AiMealSuggestion, FitnessGroup } from '../types/tracker';
import { compressProofImage } from '../utils/squadStorage';
import { getTodayKey } from '../utils/trackerStorage';

interface AiChatbotProps {
  open: boolean;
  onClose: () => void;
}

export function AiCoachButton({
  open,
  onToggle,
}: {
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={open ? 'ai-header-btn ai-header-btn-open' : 'ai-header-btn'}
      onClick={onToggle}
      aria-label={open ? 'Close AI Coach chatbot' : 'Open AI Coach chatbot'}
      aria-expanded={open}
      title="Ask AI Coach or upload food photo for calories"
    >
      <svg className="ai-fab-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M12 2a7 7 0 0 0-7 7v2.2A3.8 3.8 0 0 0 3 14.5v1A3.5 3.5 0 0 0 6.5 19H8v1.5a1.5 1.5 0 0 0 2.5 1.1L13.4 19H17.5A3.5 3.5 0 0 0 21 15.5v-1a3.8 3.8 0 0 0-2-3.3V9a7 7 0 0 0-7-7zm-2.5 10.5a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm5 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z"
        />
      </svg>
      <span>AI Coach</span>
    </button>
  );
}

export default function AiChatbot({ open, onClose }: AiChatbotProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [inputText, setInputText] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [groups, setGroups] = useState<FitnessGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [addingMealMsgId, setAddingMealMsgId] = useState<string | null>(null);
  const [addedMeals, setAddedMeals] = useState<Record<string, string>>({});
  const [mealDrafts, setMealDrafts] = useState<
    Record<string, { title: string; calories: string; proteinG: string; carbsG: string; fatG: string }>
  >({});

  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraCaptureRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (!open) return;
    squadsApi
      .list()
      .then((res) => {
        setGroups(res.groups);
        setSelectedGroupId((prev) => prev || res.groups[0]?.id || '');
      })
      .catch(() => {
        // Ignore silent channel fetch failures until user clicks Add to Meal
      });
  }, [open]);

  useEffect(() => {
    if (!open || loaded) return;
    aiApi
      .listMessages()
      .then((res) => {
        setMessages(res.messages);
        setLoaded(true);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Could not load AI chat history.');
      });
  }, [open, loaded]);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, sending, open]);

  function stopCameraStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }

  useEffect(() => {
    if (!open && cameraOpen) {
      setCameraOpen(false);
      stopCameraStream();
    }
  }, [open, cameraOpen]);

  useEffect(() => {
    if (!cameraOpen) {
      stopCameraStream();
      return;
    }

    let cancelled = false;
    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraOpen(false);
        cameraCaptureRef.current?.click();
        return;
      }
      stopCameraStream();
      setError('');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (!cancelled) {
          setCameraOpen(false);
          setError('Camera access was blocked or unavailable. You can still upload an image.');
        }
      }
    }

    void startCamera();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [cameraOpen, facingMode]);

  function handleOpenCamera() {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraCaptureRef.current?.click();
      return;
    }
    setCameraOpen(true);
  }

  function handleCapturePhoto() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError('Camera is still warming up. Try again in a moment.');
      return;
    }

    const maxWidth = 800;
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Could not capture photo.');
      return;
    }
    ctx.drawImage(video, 0, 0, width, height);
    setImageDataUrl(canvas.toDataURL('image/jpeg', 0.82));
    setCameraOpen(false);
    stopCameraStream();
  }

  function findPrecedingUserPhoto(index: number): string | undefined {
    for (let i = index - 1; i >= 0; i -= 1) {
      const candidate = messages[i];
      if (candidate.role === 'user') {
        return candidate.imageDataUrl;
      }
    }
    return undefined;
  }

  function resolveMealSuggestion(msg: AiChatMessage, index: number): AiMealSuggestion | undefined {
    if (msg.mealSuggestion?.title) return msg.mealSuggestion;
    if (msg.role !== 'assistant') return undefined;
    const prevPhoto = findPrecedingUserPhoto(index);
    if (!prevPhoto) return undefined;

    const normalized = msg.text.replace(/(\d),(\d{3})\b/g, '$1$2');
    const calMatch =
      normalized.match(/(?:calories?|kcal)\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)/i) ??
      normalized.match(/(\d+(?:\.\d+)?)\s*(?:-\s*\d+(?:\.\d+)?)?\s*kcal\b/i) ??
      normalized.match(/(\d+(?:\.\d+)?)\s*(?:to|-|–)\s*\d+(?:\.\d+)?\s*calories?\b/i);
    const proteinMatch = normalized.match(/protein\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)\s*g?/i);
    const carbsMatch = normalized.match(/carb(?:ohydrate)?s?\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)\s*g?/i);
    const fatMatch = normalized.match(/fats?\s*[:\-–~*]*\s*~?\s*(\d+(?:\.\d+)?)\s*g?/i);
    if (!calMatch && !proteinMatch) return undefined;

    const cleaned = msg.text.replace(/[*#`]/g, '');
    const explicitNameMatch = cleaned.match(
      /(?:^|\n)\s*(?:\d+[.)]\s*|[-•]\s*)?(?:estimated\s+)?meal\s+name\s*[:\-–]\s*([^\n]+)/i,
    );
    let title = '';
    if (explicitNameMatch) {
      title = explicitNameMatch[1].replace(/\([^)]*\)/g, '').split(/[.,;|]/)[0].trim().slice(0, 48);
    }

    if (!title) {
      const labelMatch = cleaned.match(
        /(?:^|\n)\s*(?:\d+[.)]\s*|[-•]\s*)?(?:meal|food|dish|item|identified foods?(?:\s*&\s*portions?)?)\s*[:\-–]\s*([^\n.;]+)/i,
      );
      let candidate = labelMatch ? labelMatch[1] : '';
      if (!candidate) {
        const phraseMatch = cleaned.match(
          /(?:image shows|photo shows|picture shows|looks like|appears to be|this is)\s+(?:a\s+|an\s+|the\s+)?([^\n.,;]+)/i,
        );
        if (phraseMatch) candidate = phraseMatch[1];
      }
      if (!candidate) {
        candidate =
          cleaned
            .split('\n')
            .map((line) => line.replace(/^\s*(?:\d+[.)]\s*|[-•>]\s*)/, '').trim())
            .find(
              (line) =>
                line.length >= 3 &&
                !/^(here|sure|based on|estimated|note|tip|calories|protein|carbs|fat|total|visual)/i.test(
                  line,
                ),
            ) || '';
      }
      candidate = candidate
        .replace(/^(?:a|an|the)\s+/i, '')
        .replace(/\([^)]*\)/g, '')
        .split(/[.,;:|]/)[0]
        .trim();
      const shortTitle = candidate.split(/\s+/).filter(Boolean).slice(0, 6).join(' ').slice(0, 48).trim();
      title = shortTitle
        ? shortTitle.charAt(0).toUpperCase() + shortTitle.slice(1)
        : 'Analyzed Meal';
    }

    return {
      title,
      calories: calMatch ? Number(calMatch[1]) : undefined,
      proteinG: proteinMatch ? Number(proteinMatch[1]) : undefined,
      carbsG: carbsMatch ? Number(carbsMatch[1]) : undefined,
      fatG: fatMatch ? Number(fatMatch[1]) : undefined,
    };
  }

  function getMealDraft(msgId: string, meal: AiMealSuggestion) {
    return (
      mealDrafts[msgId] ?? {
        title: meal.title,
        calories: typeof meal.calories === 'number' ? String(meal.calories) : '',
        proteinG: typeof meal.proteinG === 'number' ? String(meal.proteinG) : '',
        carbsG: typeof meal.carbsG === 'number' ? String(meal.carbsG) : '',
        fatG: typeof meal.fatG === 'number' ? String(meal.fatG) : '',
      }
    );
  }

  function updateMealDraft(
    msgId: string,
    meal: AiMealSuggestion,
    field: 'title' | 'calories' | 'proteinG' | 'carbsG' | 'fatG',
    value: string,
  ) {
    setMealDrafts((prev) => ({
      ...prev,
      [msgId]: {
        ...getMealDraft(msgId, meal),
        [field]: value,
      },
    }));
  }

  function parseDraftNum(raw: string): number | undefined {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : undefined;
  }

  async function handleAddMealToDay(msg: AiChatMessage, index: number) {
    const meal = resolveMealSuggestion(msg, index);
    if (!meal || addingMealMsgId) return;

    const draft = getMealDraft(msg.id, meal);
    const title = draft.title.trim() || meal.title;

    setError('');
    setAddingMealMsgId(msg.id);
    try {
      let targetGroup = groups.find((g) => g.id === selectedGroupId) ?? groups[0];
      if (!targetGroup) {
        const created = await squadsApi.create('My Fitness Log');
        targetGroup = created.group;
        setGroups([targetGroup]);
        setSelectedGroupId(targetGroup.id);
      }

      const photoDataUrl = findPrecedingUserPhoto(index);
      await squadsApi.createPost(targetGroup.id, {
        type: 'meal',
        title,
        details: meal.details || '',
        calories: parseDraftNum(draft.calories),
        proteinG: parseDraftNum(draft.proteinG),
        carbsG: parseDraftNum(draft.carbsG),
        fatG: parseDraftNum(draft.fatG),
        date: getTodayKey(),
        photoDataUrl,
      });

      setAddedMeals((prev) => ({ ...prev, [msg.id]: targetGroup.name }));
      window.dispatchEvent(new CustomEvent('dailytracker:squad-updated'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add meal to today.');
    } finally {
      setAddingMealMsgId(null);
    }
  }

  async function handleImagePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const compressed = await compressProofImage(file, 800);
      setImageDataUrl(compressed);
    } catch {
      setError('Could not read that image. Try JPG or PNG.');
    }
  }

  async function sendPrompt(textOverride?: string) {
    const text = (textOverride ?? inputText).trim();
    const img = imageDataUrl || undefined;
    if (!text && !img) return;
    if (sending) return;

    setError('');
    setSending(true);
    if (!textOverride) {
      setInputText('');
    }
    setImageDataUrl('');
    if (fileRef.current) {
      fileRef.current.value = '';
    }

    const optimisticUser: AiChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      text: text || 'Analyze uploaded image',
      imageDataUrl: img,
      createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await aiApi.sendMessage({ message: text, imageDataUrl: img });
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI request failed.');
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendPrompt();
  }

  async function handleClear() {
    try {
      await aiApi.clearMessages();
      setMessages([]);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clear history.');
    }
  }

  return open ? (
        <section className="ai-drawer" role="dialog" aria-label="AI Fitness and Calorie Chatbot">
          <header className="ai-drawer-head">
            <div className="ai-drawer-title">
              <span className="ai-status-dot" aria-hidden="true" />
              <div>
                <strong>AI Fitness &amp; Calorie Coach</strong>
                <span>Upload food photo or ask any doubt</span>
              </div>
            </div>

            <div className="ai-drawer-actions">
              {messages.length > 0 ? (
                <button type="button" className="ai-head-btn" onClick={() => void handleClear()}>
                  Clear
                </button>
              ) : null}
              <button
                type="button"
                className="ai-head-btn"
                onClick={onClose}
                aria-label="Close AI Coach"
              >
                ✕
              </button>
            </div>
          </header>

          <div className="ai-messages" ref={listRef}>
            {messages.length === 0 && !sending ? (
              <div className="ai-welcome">
                <p>
                  Ask workout, diet, or daily tracker questions — or upload a meal photo to get estimated calories and macros.
                </p>
                <div className="ai-quick-chips">
                  <button
                    type="button"
                    onClick={() => void sendPrompt('How is my progress today across tasks and water?')}
                  >
                    Check today&apos;s progress
                  </button>
                  <button
                    type="button"
                    onClick={() => void sendPrompt('Suggest a quick 25-minute workout for today')}
                  >
                    25m workout idea
                  </button>
                  <button type="button" onClick={() => fileRef.current?.click()}>
                    Upload food photo
                  </button>
                  <button type="button" onClick={handleOpenCamera}>
                    Take food photo
                  </button>
                </div>
              </div>
            ) : (
              messages.map((msg, index) => {
                const resolvedMeal = resolveMealSuggestion(msg, index);
                return (
                <div
                  key={msg.id}
                  className={msg.role === 'user' ? 'ai-msg ai-msg-user' : 'ai-msg ai-msg-bot'}
                >
                  <div className="ai-msg-meta">
                    <strong>{msg.role === 'user' ? 'You' : 'AI Coach'}</strong>
                    <span>{msg.createdAt}</span>
                  </div>
                  {msg.imageDataUrl ? (
                    <img src={msg.imageDataUrl} alt="Uploaded food or gym photo" className="ai-msg-img" />
                  ) : null}
                  <p className="ai-msg-text">{msg.text}</p>
                  {msg.role === 'assistant' && resolvedMeal ? (() => {
                    const draft = getMealDraft(msg.id, resolvedMeal);
                    const isAdded = Boolean(addedMeals[msg.id]);
                    const isBusy = addingMealMsgId === msg.id;
                    return (
                    <div className="ai-meal-action-card">
                      <label className="ai-meal-field ai-meal-title-field">
                        <span>Meal Name</span>
                        <input
                          type="text"
                          value={draft.title}
                          disabled={isAdded || isBusy}
                          onChange={(event) =>
                            updateMealDraft(msg.id, resolvedMeal, 'title', event.target.value)
                          }
                        />
                      </label>
                      <div className="ai-meal-edit-grid">
                        <label className="ai-meal-field">
                          <span>Calories</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="kcal"
                            value={draft.calories}
                            disabled={isAdded || isBusy}
                            onChange={(event) =>
                              updateMealDraft(msg.id, resolvedMeal, 'calories', event.target.value)
                            }
                          />
                        </label>
                        <label className="ai-meal-field">
                          <span>Protein (g)</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="g"
                            value={draft.proteinG}
                            disabled={isAdded || isBusy}
                            onChange={(event) =>
                              updateMealDraft(msg.id, resolvedMeal, 'proteinG', event.target.value)
                            }
                          />
                        </label>
                        <label className="ai-meal-field">
                          <span>Carbs (g)</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="g"
                            value={draft.carbsG}
                            disabled={isAdded || isBusy}
                            onChange={(event) =>
                              updateMealDraft(msg.id, resolvedMeal, 'carbsG', event.target.value)
                            }
                          />
                        </label>
                        <label className="ai-meal-field">
                          <span>Fat (g)</span>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            placeholder="g"
                            value={draft.fatG}
                            disabled={isAdded || isBusy}
                            onChange={(event) =>
                              updateMealDraft(msg.id, resolvedMeal, 'fatG', event.target.value)
                            }
                          />
                        </label>
                      </div>
                      {isAdded ? (
                        <div className="ai-meal-added-badge">
                          ✓ Added to Meal of the Day ({addedMeals[msg.id]})
                        </div>
                      ) : (
                        <div className="ai-meal-controls">
                          {groups.length > 1 ? (
                            <select
                              className="ai-meal-select"
                              value={selectedGroupId || groups[0]?.id || ''}
                              onChange={(event) => setSelectedGroupId(event.target.value)}
                              aria-label="Select channel for meal log"
                              disabled={isBusy}
                            >
                              {groups.map((g) => (
                                <option key={g.id} value={g.id}>
                                  {g.name}
                                </option>
                              ))}
                            </select>
                          ) : null}
                          <button
                            type="button"
                            className="ai-meal-add-btn"
                            disabled={isBusy}
                            onClick={() => void handleAddMealToDay(msg, index)}
                          >
                            {isBusy ? 'Adding...' : '+ Add to Meal of the Day'}
                          </button>
                        </div>
                      )}
                    </div>
                    );
                  })() : null}
                </div>
                );
              })
            )}

            {sending ? (
              <div className="ai-msg ai-msg-bot">
                <div className="ai-msg-meta">
                  <strong>AI Coach</strong>
                </div>
                <p className="ai-msg-text ai-typing">Analyzing...</p>
              </div>
            ) : null}
          </div>

          {error ? (
            <div className="ai-error" role="alert">
              {error}
            </div>
          ) : null}

          {cameraOpen ? (
            <div className="ai-camera-box">
              <video ref={videoRef} autoPlay playsInline muted className="ai-camera-video" />
              <div className="ai-camera-controls">
                <button
                  type="button"
                  className="ai-camera-flip"
                  onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
                >
                  Flip
                </button>
                <button type="button" className="ai-camera-capture" onClick={handleCapturePhoto}>
                  Capture
                </button>
                <button
                  type="button"
                  className="ai-camera-cancel"
                  onClick={() => setCameraOpen(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          {imageDataUrl ? (
            <div className="ai-img-preview-bar">
              <img src={imageDataUrl} alt="Ready to send" />
              <span>Photo attached</span>
              <button
                type="button"
                onClick={() => {
                  setImageDataUrl('');
                  if (fileRef.current) fileRef.current.value = '';
                }}
              >
                Remove
              </button>
            </div>
          ) : null}

          <form className="ai-input-bar" onSubmit={handleSubmit}>
            <input
              ref={cameraCaptureRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleImagePick}
              className="ai-hidden-input"
              aria-hidden="true"
              tabIndex={-1}
            />

            <label className="ai-upload-btn" title="Upload image from device">
              <input ref={fileRef} type="file" accept="image/*" onChange={handleImagePick} />
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21 19V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"
                />
              </svg>
            </label>

            <button
              type="button"
              className={cameraOpen ? 'ai-upload-btn ai-camera-btn-active' : 'ai-upload-btn'}
              title="Take photo with camera"
              aria-label="Take photo with camera"
              onClick={cameraOpen ? () => setCameraOpen(false) : handleOpenCamera}
              disabled={sending}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 14a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
                />
              </svg>
            </button>

            <input
              type="text"
              placeholder="Ask a doubt or attach photo..."
              value={inputText}
              onChange={(event) => setInputText(event.target.value)}
              disabled={sending}
              aria-label="Message AI Coach"
            />

            <button type="submit" disabled={sending || (!inputText.trim() && !imageDataUrl)}>
              Send
            </button>
          </form>
        </section>
  ) : null;
}
