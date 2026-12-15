import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bell, Camera, CheckCheck, MessageSquare, Plus, Send, Trash2, Upload, UserCheck } from 'lucide-react';
import type { ChatMessage, Conversation, NotificationItem, PublicProfile } from '../../shared/types.ts';
import { EmptyState } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatRelativeTime, sanitizeExternalUrl } from '../lib/validation.ts';
import {
  getOrCreateConversation,
  getPublicProfile,
  markAllNotificationsRead,
  markConversationRead,
  markNotificationRead,
  sendMessage,
  subscribeMessages,
  subscribeMyConversations,
  subscribeMyNotifications,
  subscribePublicProfiles,
  updateMyProfile,
} from '../services/firestoreService.ts';
import {
  deleteStorageFileByUrl,
  uploadProfileImage,
  validateImageFile,
} from '../services/storageService.ts';

export function MessagesPage() {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string>(searchParams.get('c') || '');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const [showNewModal, setShowNewModal] = useState(false);
  const [directory, setDirectory] = useState<PublicProfile[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeMyConversations(firebaseUser.uid, (list) => {
      setConversations(list);
      if (!selectedId && list.length > 0) {
        setSelectedId(list[0].id);
      }
    });
    return () => unsub();
  }, [firebaseUser, selectedId]);

  useEffect(() => {
    const paramId = searchParams.get('c');
    if (paramId) {
      setSelectedId(paramId);
    }
  }, [searchParams]);

  const activeConv = conversations.find((c) => c.id === selectedId) || null;

  useEffect(() => {
    if (!selectedId || !firebaseUser) {
      setMessages([]);
      return;
    }
    const unsub = subscribeMessages(selectedId, setMessages);
    return () => unsub();
  }, [firebaseUser, selectedId]);

  useEffect(() => {
    if (activeConv && firebaseUser) {
      void markConversationRead(activeConv, firebaseUser.uid);
    }
  }, [activeConv, firebaseUser]);

  useEffect(() => {
    if (!showNewModal) return;
    const unsub = subscribePublicProfiles((list) => {
      setDirectory(list.filter((p) => p.uid !== firebaseUser?.uid));
    });
    return () => unsub();
  }, [firebaseUser?.uid, showNewModal]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || !activeConv) return;
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email address before sending messages.', 'info');
      return;
    }
    if (!text.trim()) return;

    setSending(true);
    try {
      await sendMessage({
        conversation: activeConv,
        senderId: firebaseUser.uid,
        senderName: profile.fullName,
        text,
      });
      setText('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleStartConversation = async (other: PublicProfile) => {
    if (!firebaseUser || !profile) return;
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email before starting conversations.', 'info');
      return;
    }
    const convId = await getOrCreateConversation({
      myUid: firebaseUser.uid,
      myName: profile.fullName,
      myRole: profile.role,
      otherUid: other.uid,
      otherName: other.fullName,
      otherRole: other.role,
      contextLabel: 'Direct Collaboration',
    });
    setShowNewModal(false);
    setSelectedId(convId);
    setSearchParams({ c: convId });
  };

  const getOtherParticipant = (conv: Conversation) => {
    const otherUid = conv.participantIds.find((id) => id !== firebaseUser?.uid) || '';
    return {
      uid: otherUid,
      name: conv.participantNames?.[otherUid] || 'Member',
      role: conv.participantRoles?.[otherUid] || 'member',
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Messages</h1>
          <p className="text-sm text-[#94A3B8]">
            Private one-to-one conversations protected by participant-only access rules.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>New Message</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[540px]">
        {/* Conversation List */}
        <div className="lg:col-span-4 rounded-xl bg-[#151D2E] border border-slate-800 overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-800 text-xs font-semibold text-[#94A3B8]">
            Conversations ({conversations.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-800/70">
            {conversations.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#94A3B8]">
                No conversations yet. Start a message with a seller, founder, or investor.
              </div>
            ) : (
              conversations.map((conv) => {
                const other = getOtherParticipant(conv);
                const unread = Number(conv.unreadCounts?.[firebaseUser?.uid || ''] || 0);
                const active = conv.id === selectedId;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(conv.id);
                      setSearchParams({ c: conv.id });
                    }}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      active ? 'bg-[#6654F1]/15' : 'hover:bg-[#111827]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#F8FAFC] truncate">
                        {other.name}
                      </span>
                      {unread > 0 && (
                        <span className="font-mono-tabular text-xs px-1.5 py-0.5 rounded bg-[#6654F1] text-white">
                          {unread}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#94A3B8] capitalize mt-0.5">
                      {other.role} · {conv.contextLabel || 'Direct'}
                    </div>
                    <div className="text-xs text-[#94A3B8] truncate mt-1">{conv.lastMessage}</div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Active Thread */}
        <div className="lg:col-span-8 rounded-xl bg-[#151D2E] border border-slate-800 flex flex-col overflow-hidden">
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center p-8">
              <EmptyState
                title="Select a conversation"
                description="Choose a thread from the left or start a new conversation."
                icon={<MessageSquare className="w-5 h-5" />}
              />
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-[#F8FAFC]">
                    {getOtherParticipant(activeConv).name}
                  </div>
                  <div className="text-xs text-[#94A3B8] capitalize">
                    {getOtherParticipant(activeConv).role} · {activeConv.contextLabel || 'Direct'}
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-5 space-y-3 max-h-[420px]">
                {messages.length === 0 ? (
                  <p className="text-center text-sm text-[#94A3B8] py-12">
                    No messages yet. Say hello to start collaborating.
                  </p>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderId === firebaseUser?.uid;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[80%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                            isMine
                              ? 'bg-[#6654F1] text-white'
                              : 'bg-[#111827] border border-slate-800 text-[#F8FAFC]'
                          }`}
                        >
                          {msg.text}
                        </div>
                        <span className="text-[11px] text-[#94A3B8] mt-1">
                          {msg.senderName} · {formatRelativeTime(msg.createdAt)}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSend} className="p-4 border-t border-slate-800 flex items-center gap-3">
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sending || !text.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Directory Picker Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[#F8FAFC]">Start a Conversation</h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                className="text-sm text-[#94A3B8] hover:text-[#F8FAFC]"
              >
                Close
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-800">
              {directory.length === 0 ? (
                <p className="text-sm text-[#94A3B8] py-6 text-center">
                  No other registered members found yet.
                </p>
              ) : (
                directory.map((member) => (
                  <button
                    key={member.uid}
                    type="button"
                    onClick={() => void handleStartConversation(member)}
                    className="w-full text-left py-3 px-2 hover:bg-[#111827] rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <div className="text-sm font-medium text-[#F8FAFC]">{member.fullName}</div>
                      <div className="text-xs text-[#94A3B8] capitalize">
                        {member.role} {member.company ? `· ${member.company}` : ''}
                      </div>
                    </div>
                    <span className="text-xs text-[#3478F6] font-medium">Message</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function NotificationsPage() {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeMyNotifications(firebaseUser.uid, setItems);
    return () => unsub();
  }, [firebaseUser]);

  const visible = filter === 'unread' ? items.filter((i) => !i.read) : items;
  const unreadCount = items.filter((i) => !i.read).length;

  const handleMarkAll = async () => {
    await markAllNotificationsRead(items);
    showToast('All notifications marked as read.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Notifications</h1>
          <p className="text-sm text-[#94A3B8]">
            Real-time alerts generated by orders, messages, and startup inquiries.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-lg bg-[#151D2E] border border-slate-800 p-1">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                filter === 'all' ? 'bg-[#6654F1] text-white' : 'text-[#94A3B8]'
              }`}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('unread')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                filter === 'unread' ? 'bg-[#6654F1] text-white' : 'text-[#94A3B8]'
              }`}
            >
              Unread ({unreadCount})
            </button>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-700 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800 whitespace-nowrap"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark All Read</span>
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="No notifications"
          description="Real events such as new orders, messages, or investor interest inquiries will appear here."
          icon={<Bell className="w-5 h-5" />}
        />
      ) : (
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 divide-y divide-slate-800/80">
          {visible.map((item) => (
            <div
              key={item.id}
              className={`p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                item.read ? 'opacity-75' : 'bg-[#6654F1]/5'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-[#94A3B8]">
                  <span className="capitalize">{item.type.replace('_', ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatRelativeTime(item.createdAt)}</span>
                  {!item.read && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#3478F6] font-medium">Unread</span>
                    </>
                  )}
                </div>
                <div className="text-sm font-semibold text-[#F8FAFC]">{item.title}</div>
                <p className="text-sm text-[#94A3B8]">{item.body}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {item.link && (
                  <Link
                    to={item.link}
                    onClick={() => !item.read && void markNotificationRead(item.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-xs font-medium text-[#F8FAFC] hover:border-slate-500"
                  >
                    Open
                  </Link>
                )}
                {!item.read && (
                  <button
                    type="button"
                    onClick={() => void markNotificationRead(item.id)}
                    className="px-3 py-1.5 rounded-lg text-xs text-[#3478F6] hover:underline"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileSettingsPage() {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [company, setCompany] = useState(profile?.company || '');
  const [location, setLocation] = useState(profile?.location || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [storeName, setStoreName] = useState(profile?.storeName || '');
  const [storeDescription, setStoreDescription] = useState(profile?.storeDescription || '');
  const [profileImage, setProfileImage] = useState(profile?.profileImage || '');
  const [headline, setHeadline] = useState('');
  const [industriesText, setIndustriesText] = useState('');
  const [interestsText, setInterestsText] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setFullName(profile.fullName || '');
    setCompany(profile.company || '');
    setLocation(profile.location || '');
    setPhone(profile.phone || '');
    setBio(profile.bio || '');
    setStoreName(profile.storeName || '');
    setStoreDescription(profile.storeDescription || '');
    setProfileImage(profile.profileImage || '');
    setInterestsText((profile.businessInterests || []).join(', '));
  }, [profile]);

  useEffect(() => {
    if (!firebaseUser) return;
    let active = true;
    getPublicProfile(firebaseUser.uid)
      .then((pub) => {
        if (!active || !pub) return;
        setHeadline(pub.headline || '');
        setIndustriesText((pub.focusIndustries || []).join(', '));
        if (!storeName && pub.storeName) setStoreName(pub.storeName);
        if (!storeDescription && pub.storeDescription) setStoreDescription(pub.storeDescription);
        if (pub.businessInterests?.length) setInterestsText(pub.businessInterests.join(', '));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [firebaseUser]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      showToast(err, 'error');
      e.target.value = '';
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const persistProfileUpdates = async (nextImageUrl: string) => {
    if (!firebaseUser || !profile) return;
    const focusIndustries = industriesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);
    const businessInterests = interestsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);

    await updateMyProfile(firebaseUser.uid, {
      fullName: fullName.trim() || profile.fullName,
      company: company.trim(),
      location: location.trim(),
      phone: phone.trim(),
      bio: bio.trim(),
      storeName: storeName.trim(),
      storeDescription: storeDescription.trim(),
      profileImage: nextImageUrl,
      headline: headline.trim(),
      focusIndustries,
      businessInterests,
    });
  };

  const handleUploadPhoto = async () => {
    if (!firebaseUser || !profile || !selectedFile) return;
    setUploadingPhoto(true);
    try {
      const previousUrl = profileImage;
      const uploadedUrl = await uploadProfileImage(firebaseUser.uid, selectedFile);
      await persistProfileUpdates(uploadedUrl);
      if (previousUrl && previousUrl !== uploadedUrl) {
        await deleteStorageFileByUrl(previousUrl);
      }
      setProfileImage(uploadedUrl);
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl('');
      }
      showToast('Profile picture updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to upload profile picture.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = async () => {
    if (!firebaseUser || !profile) return;
    setUploadingPhoto(true);
    try {
      const previousUrl = profileImage;
      await persistProfileUpdates('');
      if (previousUrl) {
        await deleteStorageFileByUrl(previousUrl);
      }
      setProfileImage('');
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl('');
      }
      showToast('Profile picture removed.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove profile picture.', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    setSaving(true);
    try {
      let effectiveImage = sanitizeExternalUrl(profileImage);
      let previousUrlToDelete = '';
      if (selectedFile) {
        const previousUrl = profileImage;
        effectiveImage = await uploadProfileImage(firebaseUser.uid, selectedFile);
        if (previousUrl && previousUrl !== effectiveImage) {
          previousUrlToDelete = previousUrl;
        }
        setProfileImage(effectiveImage);
        setSelectedFile(null);
        if (previewUrl) {
          URL.revokeObjectURL(previewUrl);
          setPreviewUrl('');
        }
      }
      await persistProfileUpdates(effectiveImage);
      if (previousUrlToDelete) {
        await deleteStorageFileByUrl(previousUrlToDelete);
      }
      showToast('Profile settings saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const displayedAvatar = previewUrl || sanitizeExternalUrl(profileImage);
  const role = profile?.role || 'customer';

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Profile &amp; Account Settings</h1>
        <p className="text-sm text-[#94A3B8]">
          Manage your avatar, contact information, and role-specific details across VentureSphere.
        </p>
      </div>

      {/* Account Identity & Avatar Upload Card */}
      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 rounded-full overflow-hidden bg-[#111827] border border-slate-700 flex items-center justify-center shrink-0">
              {displayedAvatar ? (
                <img
                  src={displayedAvatar}
                  alt={fullName || 'Profile avatar'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-2xl font-bold text-[#F8FAFC]">
                  {(fullName || profile?.email || 'V').charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <div>
              <div className="text-base font-semibold text-[#F8FAFC]">
                {fullName || profile?.fullName || 'Member'}
              </div>
              <div className="text-xs text-[#94A3B8] mt-0.5">{profile?.email}</div>
              <div className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-[#10B981]">
                <UserCheck className="w-3.5 h-3.5" />
                <span className="capitalize">
                  {role} · {profile?.accountStatus || 'active'} ·{' '}
                  {firebaseUser?.emailVerified ? 'Verified' : 'Unverified'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleFileSelect}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111827] border border-slate-700 hover:border-slate-500 text-xs font-medium text-[#F8FAFC]"
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{displayedAvatar ? 'Change Photo' : 'Choose Photo'}</span>
            </button>

            {selectedFile && (
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={handleUploadPhoto}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-xs font-semibold text-white disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingPhoto ? 'Uploading...' : 'Save Photo'}</span>
              </button>
            )}

            {(profileImage || previewUrl) && (
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={handleRemovePhoto}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#EF4444]/40 text-xs font-medium text-[#EF4444] hover:bg-[#EF4444]/10 disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>
        <p className="text-xs text-[#94A3B8]">
          Supports JPG, JPEG, PNG, or WebP up to 5 MB. Stored securely in Firebase Storage under your user ID.
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-[#94A3B8]" htmlFor="prof-name">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-[#94A3B8]" htmlFor="prof-phone">
              Phone Number (Private)
            </label>
            <input
              id="prof-phone"
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+880 1XXX-XXXXXX"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs text-[#94A3B8]" htmlFor="prof-location">
              City / Location
            </label>
            <input
              id="prof-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Dhaka, Bangladesh"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs text-[#94A3B8]" htmlFor="prof-company">
              {role === 'investor'
                ? 'Fund / Investment Firm'
                : role === 'entrepreneur'
                  ? 'Startup / Venture Name'
                  : role === 'seller'
                    ? 'Business Legal Name'
                    : role === 'admin'
                      ? 'Department / Organization'
                      : 'Company / Organization'}
            </label>
            <input
              id="prof-company"
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>
        </div>

        {role === 'seller' && (
          <div className="space-y-4 pt-2 border-t border-slate-800/80">
            <div className="space-y-1.5">
              <label className="text-xs text-[#94A3B8]" htmlFor="prof-store-name">
                Storefront Display Name
              </label>
              <input
                id="prof-store-name"
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="e.g. Dhaka Precision Tech Store"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs text-[#94A3B8]" htmlFor="prof-store-desc">
                Store Description &amp; Fulfillment Policy
              </label>
              <textarea
                id="prof-store-desc"
                rows={3}
                value={storeDescription}
                onChange={(e) => setStoreDescription(e.target.value)}
                placeholder="Describe your product catalog, warranty coverage, and delivery timelines."
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>
          </div>
        )}

        {(role === 'entrepreneur' || role === 'investor' || role === 'admin') && (
          <div className="space-y-1.5">
            <label className="text-xs text-[#94A3B8]" htmlFor="prof-headline">
              Public Headline / Title
            </label>
            <input
              id="prof-headline"
              type="text"
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder={
                role === 'investor'
                  ? 'e.g. Seed Stage FinTech & CleanTech Investor'
                  : 'e.g. Founder & Hardware Product Architect'
              }
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>
        )}

        {(role === 'entrepreneur' || role === 'investor') && (
          <div className="space-y-1.5">
            <label className="text-xs text-[#94A3B8]" htmlFor="prof-industries">
              Focus Industries (comma-separated)
            </label>
            <input
              id="prof-industries"
              type="text"
              value={industriesText}
              onChange={(e) => setIndustriesText(e.target.value)}
              placeholder="FinTech, CleanTech, Enterprise SaaS, Logistics"
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <label className="text-xs text-[#94A3B8]" htmlFor="prof-interests">
            {role === 'customer' ? 'Product & Shopping Interests (comma-separated)' : 'Business Interests (comma-separated)'}
          </label>
          <input
            id="prof-interests"
            type="text"
            value={interestsText}
            onChange={(e) => setInterestsText(e.target.value)}
            placeholder="Hardware, Studio Audio, Green Energy, B2B SaaS"
            className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-[#94A3B8]" htmlFor="prof-image">
            Or Paste Avatar Image URL (https://)
          </label>
          <input
            id="prof-image"
            type="url"
            value={profileImage}
            onChange={(e) => setProfileImage(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs text-[#94A3B8]" htmlFor="prof-bio">
            Bio
          </label>
          <textarea
            id="prof-bio"
            rows={4}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={saving || uploadingPhoto}
          className="px-5 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Profile Changes'}
        </button>
      </form>
    </div>
  );
}
