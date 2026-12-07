import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { FitnessGroup, FitnessPost, FitnessPostType, SquadMember, UserProfile } from '../types/tracker';
import {
  compressProofImage,
  computeMemberSquadStreak,
  computeOverallSquadStreak,
  computeSquadStreakSummary,
  generateGroupCode,
  getRequiredApprovers,
  isPostVerified,
  loadFitnessGroups,
  normalizeMemberId,
  saveFitnessGroups,
} from '../utils/squadStorage';
import { formatReadableDate, getTodayKey, STREAK_GOALS } from '../utils/trackerStorage';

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

  const [groups, setGroups] = useState<FitnessGroup[]>(() => loadFitnessGroups(currentMember));
  const [selectedGroupId, setSelectedGroupId] = useState<string>(() => {
    const initial = loadFitnessGroups(currentMember);
    return initial[0]?.id ?? '';
  });
  const [actingMemberId, setActingMemberId] = useState<string>(currentMember.id);

  // Create / Join group state
  const [newGroupName, setNewGroupName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [friendName, setFriendName] = useState('');
  const [groupNotice, setGroupNotice] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Post composer state
  const [postType, setPostType] = useState<FitnessPostType>('workout');
  const [postTitle, setPostTitle] = useState('');
  const [postDetails, setPostDetails] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [composerError, setComposerError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>('all');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const groupStripRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    saveFitnessGroups(groups);
    if (onSquadStreakChange) {
      onSquadStreakChange(computeOverallSquadStreak(groups, currentMember.id));
    }
  }, [groups, currentMember.id, onSquadStreakChange]);

  // Ensure current user belongs to at least the selected group if it's the demo group, or keep their groups
  const myGroups = useMemo(
    () => groups.filter((group) => group.members.some((m) => m.id === currentMember.id)),
    [groups, currentMember.id],
  );

  const activeGroup = useMemo(
    () => myGroups.find((g) => g.id === selectedGroupId) ?? myGroups[0] ?? null,
    [myGroups, selectedGroupId],
  );

  useEffect(() => {
    if (activeGroup && !activeGroup.members.some((m) => m.id === actingMemberId)) {
      setActingMemberId(currentMember.id);
    }
  }, [activeGroup, actingMemberId, currentMember.id]);

  function scrollGroups(direction: 'left' | 'right') {
    const el = groupStripRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === 'left' ? -220 : 220, behavior: 'smooth' });
  }

  function handleCreateGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) {
      setGroupNotice('Enter a squad name to create a group.');
      return;
    }

    const code = generateGroupCode();
    const newGroup: FitnessGroup = {
      id: `group-${Date.now()}`,
      code,
      name: trimmed,
      createdAt: new Date().toISOString(),
      members: [currentMember],
      posts: [],
    };

    setGroups((prev) => [newGroup, ...prev]);
    setSelectedGroupId(newGroup.id);
    setNewGroupName('');
    setGroupNotice(`Created "${trimmed}" with code ${code}. Share it with friends!`);
  }

  function handleJoinGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleanedCode = joinCode.trim().toUpperCase();
    if (!cleanedCode) {
      setGroupNotice('Enter a group code (e.g. WAYNE-3).');
      return;
    }

    const target = groups.find((g) => g.code.toUpperCase() === cleanedCode);
    if (!target) {
      setGroupNotice(`No squad found with code "${cleanedCode}".`);
      return;
    }

    const alreadyIn = target.members.some((m) => m.id === currentMember.id);
    if (!alreadyIn) {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === target.id ? { ...g, members: [...g.members, currentMember] } : g,
        ),
      );
    }

    setSelectedGroupId(target.id);
    setJoinCode('');
    setGroupNotice(alreadyIn ? `Switched to "${target.name}".` : `Joined "${target.name}"!`);
  }

  function handleAddFriend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeGroup) return;
    const trimmed = friendName.trim();
    if (!trimmed) return;

    const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '.');
    const newMember: SquadMember = {
      id: `${slug}.${Date.now().toString(36)}@squad.local`,
      name: trimmed,
    };

    setGroups((prev) =>
      prev.map((g) =>
        g.id === activeGroup.id ? { ...g, members: [...g.members, newMember] } : g,
      ),
    );
    setFriendName('');
    setGroupNotice(`${trimmed} added to ${activeGroup.name}.`);
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setGroupNotice(`Group Code: ${code}`);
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

  function handleCreatePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeGroup) return;

    const trimmedTitle = postTitle.trim();
    if (!trimmedTitle) {
      setComposerError(
        postType === 'workout'
          ? 'Describe your workout or gym session.'
          : 'Describe the meal or food you ate.',
      );
      return;
    }

    if (postType === 'workout' && !photoDataUrl) {
      setComposerError('Upload a gym or workout photo as proof for your squad.');
      return;
    }

    const actingMember =
      activeGroup.members.find((m) => m.id === actingMemberId) ?? currentMember;

    const newPost: FitnessPost = {
      id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: postType,
      title: trimmedTitle,
      details: postDetails.trim(),
      date: getTodayKey(),
      createdAt: new Date().toISOString(),
      authorId: actingMember.id,
      authorName: actingMember.name,
      photoDataUrl: photoDataUrl || undefined,
      approvals: [],
    };

    setGroups((prev) =>
      prev.map((g) =>
        g.id === activeGroup.id ? { ...g, posts: [newPost, ...g.posts] } : g,
      ),
    );

    setPostTitle('');
    setPostDetails('');
    setPhotoDataUrl('');
    setComposerError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function handleApprovePost(postId: string) {
    if (!activeGroup) return;

    const targetPost = activeGroup.posts.find((p) => p.id === postId);
    if (!targetPost || targetPost.authorId === actingMemberId) return;

    const alreadyApproved = targetPost.approvals.includes(actingMemberId);
    const nextApprovals = alreadyApproved
      ? targetPost.approvals.filter((id) => id !== actingMemberId)
      : [...targetPost.approvals, actingMemberId];

    const updatedPost: FitnessPost = { ...targetPost, approvals: nextApprovals };
    const becameVerified = !isPostVerified(activeGroup, targetPost) && isPostVerified(activeGroup, updatedPost);

    setGroups((prev) =>
      prev.map((g) =>
        g.id === activeGroup.id
          ? {
              ...g,
              posts: g.posts.map((p) => (p.id === postId ? updatedPost : p)),
            }
          : g,
      ),
    );

    if (becameVerified && onNotify) {
      onNotify(
        'Squad Proof Verified',
        `${updatedPost.authorName}'s ${updatedPost.type} proof received full squad approval (+1 streak)!`,
      );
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

  const actingMember =
    activeGroup?.members.find((m) => m.id === actingMemberId) ?? currentMember;

  const squadStreak = useMemo(
    () => (activeGroup ? computeSquadStreakSummary(activeGroup, actingMember.id) : null),
    [activeGroup, actingMember.id],
  );

  return (
    <section className="squad-shell">
      {/* Group Selector + Horizontal Side Scroll */}
      <article className="dash-card squad-top-card">
        <div className="dash-card-head">
          <div>
            <span className="dash-eyebrow">Fitness Journey · Squads</span>
            <h2>Your Fitness Groups</h2>
          </div>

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
        </div>

        <div className="squad-strip" ref={groupStripRef}>
          {myGroups.map((group) => {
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
                  {group.code} · {group.members.length} members
                </span>
              </button>
            );
          })}
        </div>

        <div className="squad-forms-row">
          <form className="squad-inline-form" onSubmit={handleCreateGroup}>
            <input
              type="text"
              placeholder="New group name..."
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              aria-label="New group name"
            />
            <button type="submit">+ Create Group</button>
          </form>

          <form className="squad-inline-form" onSubmit={handleJoinGroup}>
            <input
              type="text"
              placeholder="Enter unique ID code (e.g. WAYNE-3)"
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
      </article>

      {activeGroup ? (
        <div className="dash-row squad-main-row">
          {/* Left: Share Meal / Workout + Feed */}
          <div className="squad-feed-col">
            <article className="dash-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">Share Update · Proof Required for Streak</span>
                  <h2>Post Meal or Workout</h2>
                </div>
                <span className="squad-acting-badge">Posting as: {actingMember.name}</span>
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
                    postType === 'workout'
                      ? 'Workout title (e.g. Pull Day + 20m Treadmill)'
                      : 'Meal title (e.g. High-protein Chicken Bowl)'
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
                      ? 'Sets, reps, duration, or gym notes...'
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

                  <button type="submit" className="task-add-btn">
                    Share to Squad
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
                  <span className="dash-eyebrow">{activeGroup.name} · Group Feed</span>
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
                  <p className="task-empty">No squad updates in this filter yet.</p>
                ) : (
                  visiblePosts.map((post) => {
                    const requiredApprovers = getRequiredApprovers(activeGroup, post.authorId);
                    const verified = isPostVerified(activeGroup, post);
                    const approvedCount = requiredApprovers.filter((m) =>
                      post.approvals.includes(m.id),
                    ).length;
                    const isSelf = post.authorId === actingMemberId;
                    const actorApproved = post.approvals.includes(actingMemberId);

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
                            <span className={post.type === 'workout' ? 'type-pill type-workout' : 'type-pill type-meal'}>
                              {post.type === 'workout' ? 'Workout' : 'Meal'}
                            </span>
                            <span className={verified ? 'verify-pill verify-done' : 'verify-pill verify-wait'}>
                              {requiredApprovers.length === 0
                                ? 'Needs Peers'
                                : verified
                                  ? 'Verified · +1 Streak'
                                  : `Pending (${approvedCount}/${requiredApprovers.length})`}
                            </span>
                          </div>
                        </div>

                        <h3 className="squad-post-title">{post.title}</h3>
                        {post.details ? <p className="squad-post-details">{post.details}</p> : null}

                        {post.photoDataUrl ? (
                          <img src={post.photoDataUrl} alt={`${post.authorName} proof`} className="squad-post-photo" />
                        ) : null}

                        <div className="approval-bar">
                          <div className="approval-chips">
                            {requiredApprovers.length === 0 ? (
                              <span className="approval-wait-note">
                                Add at least 1 friend to enable peer approvals.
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
                            <span className="self-note">Waiting on other members</span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </article>
          </div>

          {/* Right: Dedicated Fitness Daily Streak + Squad Roster */}
          <aside className="dash-stack">
            {squadStreak ? (
              <article className="dash-card streak-card">
                <div className="dash-card-head">
                  <div>
                    <span className="dash-eyebrow">Fitness Consistency · {actingMember.name}</span>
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

                <div className="streak-rule-box">
                  <div className="streak-rule-line">
                    <span className={squadStreak.todayVerified ? 'rule-check rule-check-done' : 'rule-check'}>
                      {squadStreak.todayVerified ? '✓' : '•'}
                    </span>
                    <span>
                      Separate from Daily Tasks · requires{' '}
                      <strong>{Math.max(1, activeGroup.members.length - 1)}</strong> peer approval
                      {activeGroup.members.length - 1 === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              </article>
            ) : null}

            <article className="dash-card">
              <div className="dash-card-head">
                <div>
                  <span className="dash-eyebrow">Unique Squad Code</span>
                  <h2>{activeGroup.name}</h2>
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
                Upload workout or meal proof. All{' '}
                <strong>{Math.max(0, activeGroup.members.length - 1)}</strong> other members must
                approve it to count your fitness streak.
              </p>

              <div className="roster-list">
                {activeGroup.members.map((member) => {
                  const memberStreak = computeMemberSquadStreak(activeGroup, member.id);
                  const isActing = member.id === actingMemberId;
                  return (
                    <div
                      key={member.id}
                      className={isActing ? 'roster-item roster-item-active' : 'roster-item'}
                    >
                      <div className="roster-info">
                        <strong>
                          {member.name}
                          {member.id === currentMember.id ? ' (You)' : ''}
                        </strong>
                        <span>{memberStreak}d verified streak</span>
                      </div>

                      <button
                        type="button"
                        className={isActing ? 'roster-switch-btn roster-switch-active' : 'roster-switch-btn'}
                        onClick={() => setActingMemberId(member.id)}
                        title="Switch active member view to post or approve as this friend"
                      >
                        {isActing ? 'Active' : 'View As'}
                      </button>
                    </div>
                  );
                })}
              </div>

              <form className="squad-inline-form" onSubmit={handleAddFriend}>
                <input
                  type="text"
                  placeholder="Add friend name to squad..."
                  value={friendName}
                  onChange={(event) => setFriendName(event.target.value)}
                  aria-label="Add friend name"
                />
                <button type="submit">+ Add</button>
              </form>
            </article>
          </aside>
        </div>
      ) : null}
    </section>
  );
}
