export type FollowStatus = "none" | "active" | "pending" | "self";

export type VideoCard = {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  isVerified: boolean;
  caption: string;
  videoUrl: string;
  posterUrl: string;
  soundName: string;
  durationMs: number;
  trimStartMs: number;
  trimEndMs: number;
  viewCount: number;
  likeCount: number;
  commentCount: number;
  saveCount: number;
  shareCount: number;
  repostCount: number;
  repostOf: string | null;
  repostQuote: string;
  originalUsername: string | null;
  createdAt: string;
  timeLabel: string;
  liked: boolean;
  saved: boolean;
  reposted: boolean;
  tags: string[];
};

export type ProfileDTO = {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  website: string;
  avatarUrl: string;
  bannerUrl: string;
  isPrivate: boolean;
  isVerified: boolean;
  role: string;
  status: string;
  statusNote: string;
  points: number;
  onboarded: boolean;
  followers: number;
  following: number;
  likes: number;
  videoCount: number;
  isMe: boolean;
  followStatus: FollowStatus;
  blocked: boolean;
  locked: boolean;
};

export type PublicUser = {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  isVerified: boolean;
  isPrivate: boolean;
  followers: number;
  followStatus: FollowStatus;
};

export type ViewerDTO = PublicUser & {
  followsYou: boolean;
  nudged: boolean;
  note: string;
  timeLabel: string;
};

export type SuggestedPerson = {
  user: PublicUser;
  posters: { id: string; posterUrl: string }[];
  note: string;
};


export type CommentDTO = {
  id: string;
  videoId: string;
  userId: string;
  parentId: string | null;
  body: string;
  pinned: boolean;
  likeCount: number;
  createdAt: string;
  timeLabel: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  isVerified: boolean;
  liked: boolean;
};

export type NoteDTO = {
  id: string;
  type: string;
  body: string;
  entityId: string;
  isRead: boolean;
  timeLabel: string;
  actorUsername: string | null;
  actorName: string | null;
  actorAvatar: string;
};

export type ThreadPreview = {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  isVerified: boolean;
  lastBody: string;
  timeLabel: string;
  unread: number;
};

export type MessageDTO = {
  id: string;
  senderId: string;
  username: string;
  body: string;
  kind: string;
  attachment: string;
  bubble: string;
  mine: boolean;
  timeLabel: string;
  createdAt: string;
};

export type LiveCard = {
  id: string;
  hostId: string;
  title: string;
  videoUrl: string;
  posterUrl: string;
  status: string;
  viewers: number;
  viewerPeak: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  isVerified: boolean;
  startedLabel: string;
};

export type LiveMessage = {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  body: string;
  timeLabel: string;
};

export type FeedPage = { items: VideoCard[]; nextCursor: number | null };

export type GiftKind = "spark" | "flare" | "comet" | "crown";
