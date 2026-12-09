import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { squadsApi } from '../api/client';
import type {
  FitnessGroup,
  FitnessPost,
  FitnessPostType,
  SquadMember,
  SquadMemberRole,
  UserProfile,
} from '../types/tracker';
import {
  compressProofImage,
  computeMemberSquadStreak,
  computeOverallSquadStreak,
  computeSquadStreakSummary,
  getRequiredApprovers,
  isPostVerified,
  normalizeMemberId,
} from '../utils/squadStorage';
import { formatReadableDate, getTodayKey, STREAK_GOALS } from '../utils/trackerStorage';
import FitnessCalendar from './FitnessCalendar';

interface FitnessSquadPageProps {
  user: UserProfile;
  onNotify?: (title: string, message: string) => void;
  onSquadStreakChange?: (streak: number) => void;
}

type FeedFilter = 'all' | 'workout' | 'meal' | 'pending';

export default function FitnessSquadPage({
  user,
  onNotify,
  onSquadStreakChange,
}: FitnessSquadPageProps) {
  const currentMember: SquadMember = useMemo(
    () => ({ id: normalizeMemberId(user.email), name: user.name }),
    [user.email, user.name],
  );

  const [groups, setGroups] = useState<FitnessGroup[]>([]);
  const [myHistory, setMyHistory] = useState<FitnessPost[]>([]);
  const [selectedHistoryDate, setSelectedHistoryDate] = useState<string>(() => getTodayKey());
  const [loading, setLoading] = useState(true);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');

  // Create / Join group state
  const [newGroupName, setNewGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [groupNotice, setGroupNotice] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Post composer state (separate boxes for meal macros & workout duration)
  const [postType, setPostType] = useState<FitnessPostType>('workout');
  const [postTitle, setPostTitle] = useState('');
  const [postDate, setPostDate] = useState(() => getTodayKey());
  const [caloriesInput, setCaloriesInput] = useState('');
  const [proteinInput, setProteinInput] = useState('');
  const [carbsInput, setCarbsInput] = useState('');
  const [fatInput, setFatInput] = useState('');
  const [durationInput, setDurationInput] = useState('');
  const [postDetails, setPostDetails] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [composerError, setComposerError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');

  // Group chat state
  const [chatInput, setChatInput] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageText, setEditingMessageText] = useState('');
  const [busyMessageId, setBusyMessageId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const groupStripRef = useRef<HTMLDivElement>(null);
  const chatListRef = useRef<HTMLDivElement>(null);

  async function refreshSquads(showSpinner = false) {
    if (showSpinner) setLoading(true);
    try {
      const [squadsRes, historyRes] = await Promise.all([
        squadsApi.list(),
        squadsApi.myHistory(),
      ]);
      setGroups(squadsRes.groups);
      setMyHistory(historyRes.posts);
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to load fitness squads.');
    } finally {
      if (showSpinner) setLoading(false);
    }
  }

  useEffect(() => {
    void refreshSquads(true);
    const intervalId = window.setInterval(() => {
      void refreshSquads(false);
    }, 5000);
    const onSquadUpdated = () => {
      void refreshSquads(false);
    };
    window.addEventListener('dailytracker:squad-updated', onSquadUpdated);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('dailytracker:squad-updated', onSquadUpdated);
    };
  }, []);

  useEffect(() => {
    if (onSquadStreakChange) {
      onSquadStreakChange(computeOverallSquadStreak(groups, currentMember.id));
    }
  }, [groups, currentMember.id, onSquadStreakChange]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? groups[0] ?? null,
    [groups, selectedGroupId],
  );

  const isCurrentUserAdmin = useMemo(() => {
    if (!activeGroup) return false;
    const me = activeGroup.members.find((m) => m.id === currentMember.id);
    return me?.role === 'admin';
  }, [activeGroup, currentMember.id]);

  useEffect(() => {
    const el = chatListRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeGroup?.messages.length, activeGroup?.id]);

  function scrollGroups(direction: 'left' | 'right') {
    const el = groupStripRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -220 : 220, behavior: 'smooth' });
  }

  function replaceGroup(updated: FitnessGroup) {
    setGroups((prev) => {
      const exists = prev.some((g) => g.id === updated.id);
      return exists ? prev.map((g) => (g.id === updated.id ? updated : g)) : [updated, ...prev];
    });
  }

  async function handleCreateGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) {
      setGroupNotice('Enter a channel name to create a group.');
      return;
    }

    try {
      const { group } = await squadsApi.create(trimmed);
      replaceGroup(group);
      setSelectedGroupId(group.id);
      setNewGroupName('');
      setGroupNotice(`Created "${group.name}" as Admin · Code: ${group.code}`);
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to create group.');
    }
  }

  async function handleJoinGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedCode = joinCode.trim().toUpperCase();
    if (!cleanedCode) {
      setGroupNotice('Enter a channel code.');
      return;
    }

    try {
      const { group, alreadyMember } = await squadsApi.join(cleanedCode);
      replaceGroup(group);
      setSelectedGroupId(group.id);
      setJoinCode('');
      setGroupNotice(alreadyMember ? `Opened "${group.name}".` : `Joined "${group.name}".`);
      void refreshSquads(false);
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to join channel.');
    }
  }

  async function handleToggleMemberRole(memberId: string, nextRole: SquadMemberRole) {
    if (!activeGroup) return;
    try {
      const { group } = await squadsApi.setMemberRole(activeGroup.id, memberId, nextRole);
      replaceGroup(group);
      setGroupNotice(
        nextRole === 'admin' ? 'Promoted member to channel admin.' : 'Changed admin to member.',
      );
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Could not update role.');
    }
  }

  async function handleRemoveMember(memberId: string, memberName: string) {
    if (!activeGroup) return;
    try {
      const { group } = await squadsApi.removeMember(activeGroup.id, memberId);
      replaceGroup(group);
      setGroupNotice(`Removed ${memberName} from ${activeGroup.name}.`);
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Could not remove member.');
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setGroupNotice(`Channel Code: ${code}`);
    }
  }

  async function handlePhotoSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setComposerError('');
    setUploadingPhoto(true);
    try {
      const compressed = await compressProofImage(file);
      setPhotoDataUrl(compressed);
    } catch {
      setComposerError('Could not process that image. Try a JPG or PNG file.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  function parseInputNum(val: string): number | undefined {
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    const num = Number(trimmed);
    return Number.isFinite(num) && num >= 0 ? num : undefined;
  }

  async function handleCreatePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeGroup) return;

    const trimmedTitle = postTitle.trim();
    if (!trimmedTitle) {
      setComposerError(
        postType === 'workout' ? 'Enter your workout title.' : 'Enter the meal or food name.',
      );
      return;
    }

    if (postType === 'workout' && !photoDataUrl) {
      setComposerError('Upload a gym or workout photo as proof for your squad.');
      return;
    }

    setSubmittingPost(true);
    try {
      const { group } = await squadsApi.createPost(activeGroup.id, {
        type: postType,
        title: trimmedTitle,
        details: postDetails.trim(),
        calories: postType === 'meal' ? parseInputNum(caloriesInput) : undefined,
        proteinG: postType === 'meal' ? parseInputNum(proteinInput) : undefined,
        carbsG: postType === 'meal' ? parseInputNum(carbsInput) : undefined,
        fatG: postType === 'meal' ? parseInputNum(fatInput) : undefined,
        durationMin: postType === 'workout' ? parseInputNum(durationInput) : undefined,
        date: postDate || getTodayKey(),
        photoDataUrl: photoDataUrl || undefined,
      });
      replaceGroup(group);
      setSelectedHistoryDate(postDate || getTodayKey());
      setPostTitle('');
      setCaloriesInput('');
      setProteinInput('');
      setCarbsInput('');
      setFatInput('');
      setDurationInput('');
      setPostDetails('');
      setPhotoDataUrl('');
      setComposerError('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      void refreshSquads(false);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'Failed to share post.');
    } finally {
      setSubmittingPost(false);
    }
  }

  async function handleApprovePost(postId: string) {
    if (!activeGroup) return;

    try {
      const { post, verified, group } = await squadsApi.approvePost(activeGroup.id, postId);
      replaceGroup(group);
      void refreshSquads(false);
      if (verified && onNotify) {
        onNotify(
          'Squad Proof Verified',
          `${post.authorName}'s ${post.type} proof received full squad approval (+1 streak).`,
        );
      }
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Could not update approval.');
    }
  }

  async function handleSendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeGroup) return;
    const text = chatInput.trim();
    if (!text) return;

    setChatInput('');
    try {
      const { group } = await squadsApi.sendMessage(activeGroup.id, text);
      replaceGroup(group);
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to send message.');
    }
  }

  function handleStartEditMessage(msgId: string, currentText: string) {
    setEditingMessageId(msgId);
    setEditingMessageText(currentText);
  }

  function handleCancelEditMessage() {
    setEditingMessageId(null);
    setEditingMessageText('');
  }

  async function handleSaveEditMessage(event: FormEvent<HTMLFormElement>, msgId: string) {
    event.preventDefault();
    if (!activeGroup) return;
    const text = editingMessageText.trim();
    if (!text) return;

    setBusyMessageId(msgId);
    try {
      const { group } = await squadsApi.editMessage(activeGroup.id, msgId, text);
      replaceGroup(group);
      handleCancelEditMessage();
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to edit message.');
    } finally {
      setBusyMessageId(null);
    }
  }

  async function handleDeleteMessage(msgId: string) {
    if (!activeGroup) return;
    setBusyMessageId(msgId);
    try {
      const { group } = await squadsApi.deleteMessage(activeGroup.id, msgId);
      replaceGroup(group);
      if (editingMessageId === msgId) {
        handleCancelEditMessage();
      }
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to delete message.');
    } finally {
      setBusyMessageId(null);
    }
  }

  const visiblePosts = useMemo(() => {
    if (!activeGroup) return [];
    return activeGroup.posts.filter((post) => {
      if (feedFilter === 'workout') return post.type === 'workout';
      if (feedFilter === 'meal') return post.type === 'meal';
      if (feedFilter === 'pending') return !isPostVerified(activeGroup, post);
      return true;
    });
  }, [activeGroup, feedFilter]);

  const squadStreak = useMemo(
    () => (activeGroup ? computeSquadStreakSummary(activeGroup, currentMember.id) : null),
    [activeGroup, currentMember.id],
  );

  return (
    <section className="squad-shell">
      <article className="dash-card squad-top-card">
        <div className="dash-card-head">
          <div>
            <span className="dash-eyebrow">Fitness Channels · Multi-Channel</span>
            <h2>Your Channels ({groups.length})</h2>
          </div>

          {groups.length > 0 ? (
            <div className="squad-scroll-controls">
              <button
                type="button"
                className="side-scroll-btn"
                onClick={() => scrollGroups('left')}
                aria-label="Scroll channels left"
              >
                ‹
              </button>
              <button
                type="button"
                className="side-scroll-btn"
                onClick={() => scrollGroups('right')}
                aria-label="Scroll channels right"
              >
                ›
              </button>
            </div>
          ) : null}
        </div>

        {loading ? (
          <p className="task-empty">Loading your fitness channels...</p>
        ) : groups.length > 0 ? (
          <div className="squad-strip" ref={groupStripRef}>
            {groups.map((group) => {
              const isSelected = activeGroup?.id === group.id;
              const myRole = group.members.find((m) => m.id === currentMember.id)?.role ?? 'member';
              return (
                <button
                  key={group.id}
                  type="button"
                  className={isSelected ? 'squad-chip squad-chip-active' : 'squad-chip'}
                  onClick={() => setSelectedGroupId(group.id)}
                >
                  <div className="squad-chip-top">
                    <strong>{group.name}</strong>
                    {myRole === 'admin' ? <span className="admin-tag">Admin</span> : null}
                  </div>
                  <span>
                    {group.code} · {group.members.length}{' '}
                    {group.members.length === 1 ? 'member' : 'members'}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <p className="task-empty">
            No fitness channels yet. Create a channel (you become Admin) or join multiple channels with friend codes.
          </p>
        )}

        <div className="squad-forms-row">
          <form className="squad-inline-form" onSubmit={handleCreateGroup}>
            <input
              type="text"
              placeholder="New channel name..."
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              aria-label="New channel name"
            />
            <button type="submit">+ Create Channel</button>
          </form>

          <form className="squad-inline-form" onSubmit={handleJoinGroup}>
            <input
              type="text"
              placeholder="Join channel with code..."
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value)}
              aria-label="Join channel by code"
            />
            <button type="submit" className="squad-join-btn">
              Join Code
            </button>
          </form>
        </div>

        {groupNotice ? <p className="squad-notice">{groupNotice}</p> : null}
      </article>

      {activeGroup ? (
        <div className="dash-row squad-main-row">
          {/* Left Column: Post Proof + Squad Feed */}
          <div className="squad-feed-col">
            <article className="dash-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">Share Update · {activeGroup.name}</span>
                  <h2>Post Meal or Workout</h2>
                </div>
                <span className="squad-acting-badge">{currentMember.name}</span>
              </div>

              <div className="post-type-toggle" role="tablist" aria-label="Post type">
                <button
                  type="button"
                  role="tab"
                  aria-selected={postType === 'workout'}
                  className={postType === 'workout' ? 'auth-tab auth-tab-active' : 'auth-tab'}
                  onClick={() => {
                    setPostType('workout');
                    setComposerError('');
                  }}
                >
                  Workout / Gym (Photo Proof)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={postType === 'meal'}
                  className={postType === 'meal' ? 'auth-tab auth-tab-active' : 'auth-tab'}
                  onClick={() => {
                    setPostType('meal');
                    setComposerError('');
                  }}
                >
                  Meal / Food Log
                </button>
              </div>

              <form className="squad-post-form" onSubmit={handleCreatePost}>
                <div className="post-title-date-row">
                  <label className="field-block">
                    <span>{postType === 'workout' ? 'Workout Title' : 'Meal / Food Name'}</span>
                    <input
                      type="text"
                      className="task-title-input"
                      placeholder={
                        postType === 'workout'
                          ? 'e.g. Push Day + Cardio'
                          : 'e.g. Grilled Chicken Rice Bowl'
                      }
                      value={postTitle}
                      onChange={(event) => {
                        setPostTitle(event.target.value);
                        if (composerError) setComposerError('');
                      }}
                    />
                  </label>

                  <label className="field-block">
                    <span>Date</span>
                    <input
                      type="date"
                      className="task-title-input"
                      value={postDate}
                      onChange={(event) => setPostDate(event.target.value)}
                      aria-label="Log date"
                    />
                  </label>
                </div>

                {postType === 'meal' ? (
                  <div className="macro-inputs-grid">
                    <label className="field-block">
                      <span>Calories (kcal)</span>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        placeholder="e.g. 540"
                        value={caloriesInput}
                        onChange={(event) => setCaloriesInput(event.target.value)}
                      />
                    </label>
                    <label className="field-block">
                      <span>Protein (g)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        placeholder="e.g. 42"
                        value={proteinInput}
                        onChange={(event) => setProteinInput(event.target.value)}
                      />
                    </label>
                    <label className="field-block">
                      <span>Carbs (g)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        placeholder="e.g. 55"
                        value={carbsInput}
                        onChange={(event) => setCarbsInput(event.target.value)}
                      />
                    </label>
                    <label className="field-block">
                      <span>Fat (g)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        placeholder="e.g. 14"
                        value={fatInput}
                        onChange={(event) => setFatInput(event.target.value)}
                      />
                    </label>
                  </div>
                ) : (
                  <div className="workout-inputs-grid">
                    <label className="field-block">
                      <span>Duration (minutes)</span>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        placeholder="e.g. 45"
                        value={durationInput}
                        onChange={(event) => setDurationInput(event.target.value)}
                      />
                    </label>
                  </div>
                )}

                <label className="field-block">
                  <span>{postType === 'workout' ? 'Sets, Reps & Notes' : 'Ingredients / Notes'}</span>
                  <input
                    type="text"
                    className="task-title-input"
                    placeholder={
                      postType === 'workout'
                        ? 'e.g. Bench 4x8, Incline DB 3x10'
                        : 'e.g. 200g chicken breast, basmati rice, broccoli'
                    }
                    value={postDetails}
                    onChange={(event) => setPostDetails(event.target.value)}
                  />
                </label>

                <div className="proof-upload-row">
                  <label className="proof-file-label">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoSelect}
                    />
                    <span>
                      {uploadingPhoto
                        ? 'Processing photo...'
                        : photoDataUrl
                          ? 'Change Photo Proof'
                          : postType === 'workout'
                            ? '+ Upload Gym / Workout Photo'
                            : '+ Add Meal Photo (Optional)'}
                    </span>
                  </label>

                  <button type="submit" className="task-add-btn" disabled={submittingPost}>
                    {submittingPost ? 'Sharing...' : 'Share to Channel'}
                  </button>
                </div>

                {photoDataUrl ? (
                  <div className="proof-preview-wrap">
                    <img src={photoDataUrl} alt="Proof preview" className="proof-preview-img" />
                    <button
                      type="button"
                      className="proof-remove-btn"
                      onClick={() => {
                        setPhotoDataUrl('');
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                    >
                      Remove Photo
                    </button>
                  </div>
                ) : null}

                {composerError ? (
                  <p className="task-form-hint" role="alert">
                    {composerError}
                  </p>
                ) : null}
              </form>
            </article>

            <article className="dash-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">{activeGroup.name}</span>
                  <h2>Channel Proofs &amp; Meals</h2>
                </div>

                <div className="task-filter-row" role="tablist" aria-label="Filter channel feed">
                  {(['all', 'workout', 'meal', 'pending'] as FeedFilter[]).map((item) => (
                    <button
                      key={item}
                      type="button"
                      role="tab"
                      aria-selected={feedFilter === item}
                      className={feedFilter === item ? 'filter-tab filter-tab-active' : 'filter-tab'}
                      onClick={() => setFeedFilter(item)}
                    >
                      {item === 'all'
                        ? 'All'
                        : item === 'workout'
                          ? 'Workouts'
                          : item === 'meal'
                            ? 'Meals'
                            : 'Needs Approval'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="squad-feed-list">
                {visiblePosts.length === 0 ? (
                  <p className="task-empty">No meals or workout proofs posted in this channel yet.</p>
                ) : (
                  visiblePosts.map((post) => {
                    const requiredApprovers = getRequiredApprovers(activeGroup, post.authorId);
                    const verified = isPostVerified(activeGroup, post);
                    const approvedCount = requiredApprovers.filter((m) =>
                      post.approvals.includes(m.id),
                    ).length;
                    const isSelf = post.authorId === currentMember.id;
                    const actorApproved = post.approvals.includes(currentMember.id);

                    return (
                      <div
                        key={post.id}
                        className={verified ? 'squad-post squad-post-verified' : 'squad-post'}
                      >
                        <div className="squad-post-head">
                          <div>
                            <strong>{post.authorName}</strong>
                            <span> · {formatReadableDate(post.date)}</span>
                          </div>
                          <div className="squad-post-badges">
                            <span
                              className={
                                post.type === 'workout' ? 'type-pill type-workout' : 'type-pill type-meal'
                              }
                            >
                              {post.type === 'workout' ? 'Workout' : 'Meal'}
                            </span>
                            <span className={verified ? 'verify-pill verify-done' : 'verify-pill verify-wait'}>
                              {requiredApprovers.length === 0
                                ? 'Needs Members'
                                : verified
                                  ? 'Verified · +1 Streak'
                                  : `Pending (${approvedCount}/${requiredApprovers.length})`}
                            </span>
                          </div>
                        </div>

                        <h3 className="squad-post-title">{post.title}</h3>

                        {(typeof post.calories === 'number' ||
                          typeof post.proteinG === 'number' ||
                          typeof post.carbsG === 'number' ||
                          typeof post.fatG === 'number' ||
                          typeof post.durationMin === 'number') ? (
                          <div className="macro-chips">
                            {typeof post.calories === 'number' ? (
                              <span className="macro-chip macro-kcal">{post.calories} kcal</span>
                            ) : null}
                            {typeof post.proteinG === 'number' ? (
                              <span className="macro-chip macro-protein">{post.proteinG}g Protein</span>
                            ) : null}
                            {typeof post.carbsG === 'number' ? (
                              <span className="macro-chip">{post.carbsG}g Carbs</span>
                            ) : null}
                            {typeof post.fatG === 'number' ? (
                              <span className="macro-chip">{post.fatG}g Fat</span>
                            ) : null}
                            {typeof post.durationMin === 'number' ? (
                              <span className="macro-chip macro-protein">{post.durationMin} min</span>
                            ) : null}
                          </div>
                        ) : null}

                        {post.details ? <p className="squad-post-details">{post.details}</p> : null}

                        {post.photoDataUrl ? (
                          <img
                            src={post.photoDataUrl}
                            alt={`${post.authorName} proof`}
                            className="squad-post-photo"
                          />
                        ) : null}

                        <div className="approval-bar">
                          <div className="approval-chips">
                            {requiredApprovers.length === 0 ? (
                              <span className="approval-wait-note">
                                Share code {activeGroup.code} so members can join and approve proofs.
                              </span>
                            ) : (
                              requiredApprovers.map((peer) => {
                                const hasApproved = post.approvals.includes(peer.id);
                                return (
                                  <span
                                    key={peer.id}
                                    className={hasApproved ? 'peer-chip peer-chip-ok' : 'peer-chip'}
                                  >
                                    {peer.name}: {hasApproved ? 'Approved ✓' : 'Waiting'}
                                  </span>
                                );
                              })
                            )}
                          </div>

                          {!isSelf && requiredApprovers.length > 0 ? (
                            <button
                              type="button"
                              className={actorApproved ? 'approve-btn approve-btn-done' : 'approve-btn'}
                              onClick={() => handleApprovePost(post.id)}
                            >
                              {actorApproved ? 'Approved ✓ (Undo)' : 'Approve Proof'}
                            </button>
                          ) : isSelf && !verified && requiredApprovers.length > 0 ? (
                            <span className="self-note">Waiting on channel approvals</span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </article>
          </div>

          {/* Right Column: Fitness Daily Streak + Group Chat + Channel Members & Admin Controls */}
          <aside className="dash-stack">
            {squadStreak ? (
              <article className="dash-card streak-card">
                <div className="dash-card-head">
                  <div>
                    <span className="dash-eyebrow">Fitness Consistency</span>
                    <h2>Fitness Daily Streak</h2>
                  </div>
                  <span
                    className={`streak-pill ${
                      squadStreak.todayVerified
                        ? 'streak-pill-active'
                        : squadStreak.todayPending
                          ? 'streak-pill-pending'
                          : 'streak-pill-muted'
                    }`}
                  >
                    {squadStreak.todayVerified
                      ? 'Verified (+1)'
                      : squadStreak.todayPending
                        ? 'Awaiting Peers'
                        : 'Needs Proof'}
                  </span>
                </div>

                <div className="streak-hero">
                  <div className="streak-count-box">
                    <strong>{squadStreak.currentStreak}</strong>
                    <span>{squadStreak.currentStreak === 1 ? 'Day' : 'Days'}</span>
                  </div>

                  <div className="streak-meta">
                    <div className="streak-rank-row">
                      <span className="meta-label">Streak Goal</span>
                      <strong className="rank-value">{squadStreak.tierTitle}</strong>
                    </div>
                    <div className="streak-rank-row">
                      <span className="meta-label">Best</span>
                      <strong>{squadStreak.bestStreak}d</strong>
                    </div>
                    <div className="streak-rank-row">
                      <span className="meta-label">Verified Proofs</span>
                      <strong>{squadStreak.verifiedCount}</strong>
                    </div>
                    {squadStreak.nextTierTitle ? (
                      <p className="streak-next-rank">
                        {squadStreak.daysToNextTier}d to <span>{squadStreak.nextTierTitle}</span>
                      </p>
                    ) : (
                      <p className="streak-next-rank">Premium tier reached</p>
                    )}
                  </div>
                </div>

                <div className="streak-tiers" aria-label="Fitness streak goal tiers">
                  {[...STREAK_GOALS].reverse().map((tier) => {
                    const isUnlocked = squadStreak.currentStreak >= tier.minDays;
                    const isCurrent = squadStreak.tierTitle === tier.title;
                    return (
                      <div
                        key={tier.title}
                        className={[
                          'streak-tier-pill',
                          isUnlocked ? 'streak-tier-unlocked' : '',
                          isCurrent ? 'streak-tier-current' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                      >
                        <strong>{tier.title}</strong>
                        <span>{tier.minDays}d+</span>
                      </div>
                    );
                  })}
                </div>
              </article>
            ) : null}

            {/* Group Chat Card */}
            <article className="dash-card chat-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">Group Chat</span>
                  <h2>{activeGroup.name} Chat</h2>
                </div>
                <span className="counter-pill counter-pending">
                  {activeGroup.messages.length} msgs
                </span>
              </div>

              <div className="chat-messages" ref={chatListRef}>
                {activeGroup.messages.length === 0 ? (
                  <p className="chat-empty">No messages yet. Say hello to your squad.</p>
                ) : (
                  activeGroup.messages.map((msg) => {
                    const isMine = msg.senderId === currentMember.id;
                    const canDelete = isMine || isCurrentUserAdmin;
                    const isEditing = editingMessageId === msg.id;
                    const isBusy = busyMessageId === msg.id;
                    return (
                      <div
                        key={msg.id}
                        className={isMine ? 'chat-bubble chat-bubble-mine' : 'chat-bubble'}
                      >
                        <div className="chat-bubble-meta">
                          <strong>{isMine ? 'You' : msg.senderName}</strong>
                          <div className="chat-meta-right">
                            <span>
                              {msg.createdAt}
                              {msg.edited ? ' · edited' : ''}
                            </span>
                            {!isEditing && (isMine || canDelete) ? (
                              <div className="chat-msg-actions">
                                {isMine ? (
                                  <button
                                    type="button"
                                    className="chat-msg-btn"
                                    disabled={isBusy}
                                    onClick={() => handleStartEditMessage(msg.id, msg.text)}
                                  >
                                    Edit
                                  </button>
                                ) : null}
                                {canDelete ? (
                                  <button
                                    type="button"
                                    className="chat-msg-btn chat-msg-btn-del"
                                    disabled={isBusy}
                                    onClick={() => handleDeleteMessage(msg.id)}
                                  >
                                    Delete
                                  </button>
                                ) : null}
                              </div>
                            ) : null}
                          </div>
                        </div>
                        {isEditing ? (
                          <form
                            className="chat-edit-form"
                            onSubmit={(event) => handleSaveEditMessage(event, msg.id)}
                          >
                            <input
                              type="text"
                              value={editingMessageText}
                              onChange={(event) => setEditingMessageText(event.target.value)}
                              aria-label="Edit message"
                              autoFocus
                            />
                            <div className="chat-edit-actions">
                              <button type="submit" className="chat-edit-save" disabled={isBusy}>
                                Save
                              </button>
                              <button
                                type="button"
                                className="chat-edit-cancel"
                                disabled={isBusy}
                                onClick={handleCancelEditMessage}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        ) : (
                          <p>{msg.text}</p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <form className="chat-form" onSubmit={handleSendChat}>
                <input
                  type="text"
                  placeholder="Message your squad..."
                  value={chatInput}
                  onChange={(event) => setChatInput(event.target.value)}
                  aria-label="Group chat message"
                />
                <button type="submit">Send</button>
              </form>
            </article>

            {/* Channel Members & Admin Controls */}
            <article className="dash-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">
                    {isCurrentUserAdmin ? 'Admin Controls Active' : 'Channel Code'}
                  </span>
                  <h2>Channel Members</h2>
                </div>
                <button
                  type="button"
                  className="copy-code-btn"
                  onClick={() => handleCopyCode(activeGroup.code)}
                >
                  {copiedCode ? 'Copied!' : activeGroup.code}
                </button>
              </div>

              <p className="squad-rule-summary">
                Share code <strong>{activeGroup.code}</strong> to invite friends. Admins can
                promote other members to Admin or remove members.
              </p>

              <div className="roster-list">
                {activeGroup.members.map((member) => {
                  const memberStreak = computeMemberSquadStreak(activeGroup, member.id);
                  const isMe = member.id === currentMember.id;
                  const role: SquadMemberRole = member.role === 'admin' ? 'admin' : 'member';
                  const adminCount = activeGroup.members.filter((m) => m.role === 'admin').length;

                  return (
                    <div
                      key={member.id}
                      className={isMe ? 'roster-item roster-item-active' : 'roster-item'}
                    >
                      <div className="roster-info">
                        <div className="roster-name-line">
                          <strong>
                            {member.name}
                            {isMe ? ' (You)' : ''}
                          </strong>
                          <span className={role === 'admin' ? 'admin-tag' : 'roster-role-tag'}>
                            {role === 'admin' ? 'Admin' : 'Member'}
                          </span>
                        </div>
                        <span className="roster-streak-sub">{memberStreak}d verified streak</span>
                      </div>

                      {isCurrentUserAdmin && !isMe ? (
                        <div className="roster-admin-actions">
                          <button
                            type="button"
                            className="roster-action-btn"
                            disabled={role === 'admin' && adminCount <= 1}
                            onClick={() =>
                              void handleToggleMemberRole(
                                member.id,
                                role === 'admin' ? 'member' : 'admin',
                              )
                            }
                          >
                            {role === 'admin' ? 'Demote' : 'Make Admin'}
                          </button>
                          <button
                            type="button"
                            className="roster-remove-btn"
                            onClick={() => void handleRemoveMember(member.id, member.name)}
                          >
                            Remove
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </article>
          </aside>
        </div>
      ) : null}

      {/* Full-width Personal Fitness Calendar & Daily Nutrition/Workout Breakdown */}
      <FitnessCalendar
        posts={myHistory}
        selectedDate={selectedHistoryDate}
        onSelectDate={setSelectedHistoryDate}
      />
    </section>
  );
}
