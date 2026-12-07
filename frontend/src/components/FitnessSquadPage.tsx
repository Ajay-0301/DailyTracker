import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { squadsApi } from '../api/client';
import type {
  FitnessGroup,
  FitnessPostType,
  SquadMember,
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
import { formatReadableDate, STREAK_GOALS } from '../utils/trackerStorage';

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
  const [loading, setLoading] = useState(true);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');

  // Create / Join group state
  const [newGroupName, setNewGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [groupNotice, setGroupNotice] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Post composer state
  const [postType, setPostType] = useState<FitnessPostType>('workout');
  const [postTitle, setPostTitle] = useState('');
  const [postDetails, setPostDetails] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [composerError, setComposerError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');

  // Group chat state
  const [chatInput, setChatInput] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const groupStripRef = useRef<HTMLDivElement>(null);
  const chatListRef = useRef<HTMLDivElement>(null);

  async function refreshSquads(showSpinner = false) {
    if (showSpinner) setLoading(true);
    try {
      const res = await squadsApi.list();
      setGroups(res.groups);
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
    return () => window.clearInterval(intervalId);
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
      setGroupNotice('Enter a squad name to create a group.');
      return;
    }

    try {
      const { group } = await squadsApi.create(trimmed);
      replaceGroup(group);
      setSelectedGroupId(group.id);
      setNewGroupName('');
      setGroupNotice(`Created "${group.name}" · Code: ${group.code}`);
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to create group.');
    }
  }

  async function handleJoinGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedCode = joinCode.trim().toUpperCase();
    if (!cleanedCode) {
      setGroupNotice('Enter a group code.');
      return;
    }

    try {
      const { group, alreadyMember } = await squadsApi.join(cleanedCode);
      replaceGroup(group);
      setSelectedGroupId(group.id);
      setJoinCode('');
      setGroupNotice(alreadyMember ? `Opened "${group.name}".` : `Joined "${group.name}".`);
    } catch (err) {
      setGroupNotice(err instanceof Error ? err.message : 'Failed to join squad.');
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setGroupNotice(`Squad Code: ${code}`);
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

  async function handleCreatePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeGroup) return;

    const trimmedTitle = postTitle.trim();
    if (!trimmedTitle) {
      setComposerError(
        postType === 'workout'
          ? 'Enter your workout title.'
          : 'Enter the meal or food you had.',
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
        photoDataUrl: photoDataUrl || undefined,
      });
      replaceGroup(group);
      setPostTitle('');
      setPostDetails('');
      setPhotoDataUrl('');
      setComposerError('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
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
            <span className="dash-eyebrow">Fitness Groups</span>
            <h2>Create or Join a Squad</h2>
          </div>

          {groups.length > 0 ? (
            <div className="squad-scroll-controls">
              <button
                type="button"
                className="side-scroll-btn"
                onClick={() => scrollGroups('left')}
                aria-label="Scroll groups left"
              >
                ‹
              </button>
              <button
                type="button"
                className="side-scroll-btn"
                onClick={() => scrollGroups('right')}
                aria-label="Scroll groups right"
              >
                ›
              </button>
            </div>
          ) : null}
        </div>

        {loading ? (
          <p className="task-empty">Loading your fitness squads...</p>
        ) : groups.length > 0 ? (
          <div className="squad-strip" ref={groupStripRef}>
            {groups.map((group) => {
              const isSelected = activeGroup?.id === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  className={isSelected ? 'squad-chip squad-chip-active' : 'squad-chip'}
                  onClick={() => setSelectedGroupId(group.id)}
                >
                  <strong>{group.name}</strong>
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
            No fitness squads yet. Create a group below to generate a unique code, or join a friend&apos;s code.
          </p>
        )}

        <div className="squad-forms-row">
          <form className="squad-inline-form" onSubmit={handleCreateGroup}>
            <input
              type="text"
              placeholder="New squad name..."
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              aria-label="New squad name"
            />
            <button type="submit">+ Create Group</button>
          </form>

          <form className="squad-inline-form" onSubmit={handleJoinGroup}>
            <input
              type="text"
              placeholder="Enter friend's unique ID code..."
              value={joinCode}
              onChange={(event) => setJoinCode(event.target.value)}
              aria-label="Join group by code"
            />
            <button type="submit" className="squad-join-btn">
              Join Code
            </button>
          </form>
        </div>

        {groupNotice ? <p className="squad-notice">{groupNotice}</p> : null}

        <p className="sync-note">
          Connected to MongoDB API — squads, gym photo proofs, peer approvals, and group chat sync across devices.
        </p>
      </article>

      {activeGroup ? (
        <div className="dash-row squad-main-row">
          {/* Left Column: Post Proof + Squad Feed */}
          <div className="squad-feed-col">
            <article className="dash-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">Share Update</span>
                  <h2>Post Meal or Workout Proof</h2>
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
                <input
                  type="text"
                  className="task-title-input"
                  placeholder={
                    postType === 'workout' ? 'Workout title...' : 'Meal or food title...'
                  }
                  value={postTitle}
                  onChange={(event) => {
                    setPostTitle(event.target.value);
                    if (composerError) setComposerError('');
                  }}
                />

                <input
                  type="text"
                  className="task-title-input"
                  placeholder={
                    postType === 'workout'
                      ? 'Duration, reps, or notes...'
                      : 'Calories, protein, or ingredients...'
                  }
                  value={postDetails}
                  onChange={(event) => setPostDetails(event.target.value)}
                />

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
                    {submittingPost ? 'Sharing...' : 'Share to Squad'}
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
                  <h2>Squad Proofs &amp; Meals</h2>
                </div>

                <div className="task-filter-row" role="tablist" aria-label="Filter squad feed">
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
                  <p className="task-empty">No meals or workout proofs posted yet.</p>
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
                            <span className="self-note">Waiting on squad approvals</span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </article>
          </div>

          {/* Right Column: Fitness Daily Streak + Group Chat + Squad Members */}
          <aside className="dash-stack">
            {squadStreak ? (
              <article className="dash-card streak-card">
                <div className="dash-card-head">
                  <div>
                    <span className="dash-eyebrow">Fitness Consistency</span>
                    <h2>Fitness Daily Streak</h2>
                  </div>
                  <span
                    className={`streak-pill ${squadStreak.todayVerified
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
                    return (
                      <div
                        key={msg.id}
                        className={isMine ? 'chat-bubble chat-bubble-mine' : 'chat-bubble'}
                      >
                        <div className="chat-bubble-meta">
                          <strong>{isMine ? 'You' : msg.senderName}</strong>
                          <span>{msg.createdAt}</span>
                        </div>
                        <p>{msg.text}</p>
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

            {/* Squad Members & Invite Code */}
            <article className="dash-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">Invite Code</span>
                  <h2>Squad Members</h2>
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
                Share code <strong>{activeGroup.code}</strong> with friends. When someone posts
                proof, all <strong>{Math.max(1, activeGroup.members.length - 1)}</strong> other
                members must approve it to add to their fitness streak.
              </p>

              <div className="roster-list">
                {activeGroup.members.map((member) => {
                  const memberStreak = computeMemberSquadStreak(activeGroup, member.id);
                  const isMe = member.id === currentMember.id;
                  return (
                    <div
                      key={member.id}
                      className={isMe ? 'roster-item roster-item-active' : 'roster-item'}
                    >
                      <div className="roster-info">
                        <strong>
                          {member.name}
                          {isMe ? ' (You)' : ''}
                        </strong>
                        <span>{memberStreak}d verified streak</span>
                      </div>
                      <span className="roster-role-tag">{isMe ? 'You' : 'Member'}</span>
                    </div>
                  );
                })}
              </div>
            </article>
          </aside>
        </div>
      ) : null}
    </section>
  );
}
