import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { aiApi } from '../api/client';
import type { AiChatMessage } from '../types/tracker';
import { compressProofImage } from '../utils/squadStorage';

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

  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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
                </div>
              </div>
            ) : (
              messages.map((msg) => (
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
                </div>
              ))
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
            <label className="ai-upload-btn" title="Upload food or workout photo">
              <input ref={fileRef} type="file" accept="image/*" onChange={handleImagePick} />
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 14a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"
                />
              </svg>
            </label>

            <input
              type="text"
              placeholder="Ask a doubt or upload food photo..."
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
