import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AtSign, BadgeCheck, Heart, Image as ImageIcon, Pin, Smile, ThumbsDown, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { addComment, deleteComment, getComments, pinComment, toggleCommentLike } from "@/lib/vyro/api";
import type { CommentDTO } from "@/lib/vyro/types";
import { useVyro } from "@/components/vyro/provider";
import { Avatar } from "@/components/vyro/avatar";
import { fail } from "@/components/vyro/caption";

export function Comments({
  videoId,
  canPin,
  tone = "ink",
  onClose,
}: {
  videoId: string;
  canPin: boolean;
  tone?: "ink" | "paper";
  onClose?: () => void;
}) {
  const { me, authPending } = useVyro();
  const [items, setItems] = useState<CommentDTO[]>([]);
  const [body, setBody] = useState("");
  const [parentId, setParentId] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const paper = tone === "paper";

  function load() {
    setLoading(true);
    getComments({ data: { id: videoId } })
      .then(setItems)
      .catch((error) => toast.error(fail(error)))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // reload when the clip changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoId]);

  const roots = items.filter((item) => !item.parentId);
  const replies = (id: string) => items.filter((item) => item.parentId === id);
  const parent = items.find((item) => item.id === parentId);

  async function send() {
    if (!me) return;
    setBusy(true);
    try {
      const created = await addComment({ data: { videoId, parentId, body } });
      setItems((prev) => [...prev, created]);
      setBody("");
      setParentId("");
    } catch (error) {
      toast.error(fail(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`flex h-full min-h-80 flex-1 flex-col ${paper ? "bg-paper-card text-ink" : ""}`}>
      <div className={`flex items-center px-2 py-1 ${paper ? "" : "sr-only"}`}>
        <span className="w-11" />
        <h2 className="flex-1 text-center text-sm font-semibold">{items.length} comments</h2>
        {onClose ? (
          <button type="button" aria-label="Close panel" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-chip text-ink-soft">
            <X className="h-5 w-5" />
          </button>
        ) : (
          <span className="w-11" />
        )}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
        {loading ? <p className={`text-sm ${paper ? "text-ink-soft" : "text-muted"}`}>Loading comments…</p> : null}
        {!loading && roots.length === 0 ? <p className={`text-sm ${paper ? "text-ink-soft" : "text-muted"}`}>No comments yet. Start the thread.</p> : null}
        {roots.map((comment) => (
          <Thread
            key={comment.id}
            comment={comment}
            replies={replies(comment.id)}
            canPin={canPin}
            mine={me?.userId}
            paper={paper}
            onChange={load}
            onReply={(id) => setParentId(id)}
          />
        ))}
      </div>
      <div className={`p-3 ${paper ? "border-t border-white/10" : "border-t border-line"}`}>
        {parent ? (
          <p className={`mb-2 flex items-center justify-between text-xs ${paper ? "text-ink-soft" : "text-muted"}`}>
            Replying to @{parent.username}
            <button type="button" onClick={() => setParentId("")} className="underline">
              Cancel
            </button>
          </p>
        ) : null}
        {authPending ? <div className={`h-11 animate-pulse rounded-full ${paper ? "bg-chip" : "bg-elevated"}`} /> : null}
        {!authPending && !me ? (
          <Link to="/login" className="flex h-11 items-center justify-center rounded-full bg-accent font-semibold text-accent-ink">
            Sign in to comment
          </Link>
        ) : null}
        {me ? (
          <form
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void send();
            }}
          >
            <Avatar name={me.displayName} url={me.avatarUrl} size="sm" />
            <input
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Add comment..."
              className={`h-11 min-w-0 flex-1 rounded-full px-4 text-sm outline-none ${paper ? "bg-chip text-ink placeholder:text-ink-soft" : "border border-line bg-elevated focus:border-accent"}`}
            />
            {body.trim() ? (
              <button type="submit" disabled={busy} className="text-sm font-semibold text-sky-500 disabled:opacity-50">
                Post
              </button>
            ) : (
              <span className={`flex items-center gap-2 ${paper ? "text-ink" : "text-muted"}`}>
                <button type="button" aria-label="Photo" onClick={() => toast("Photos in comments aren't on yet")} className="grid h-9 w-9 place-items-center">
                  <ImageIcon className="h-5 w-5" />
                </button>
                <button type="button" aria-label="Emoji" onClick={() => setBody((value) => `${value}😊`)} className="grid h-9 w-9 place-items-center">
                  <Smile className="h-5 w-5" />
                </button>
                <button type="button" aria-label="Mention" onClick={() => setBody((value) => `${value}@`)} className="grid h-9 w-9 place-items-center">
                  <AtSign className="h-5 w-5" />
                </button>
              </span>
            )}
          </form>
        ) : null}
      </div>
    </div>
  );
}

function Thread({
  comment,
  replies,
  canPin,
  mine,
  paper,
  onReply,
  onChange,
}: {
  comment: CommentDTO;
  replies: CommentDTO[];
  canPin: boolean;
  mine?: string;
  paper: boolean;
  onReply: (id: string) => void;
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <CommentRow comment={comment} canPin={canPin} mine={mine} paper={paper} onReply={onReply} onChange={onChange} />
      {replies.length && !open ? (
        <button type="button" className={`ml-10 mt-1 text-xs font-semibold ${paper ? "text-ink-soft" : "text-muted"}`} onClick={() => setOpen(true)}>
          — View {replies.length} {replies.length === 1 ? "reply" : "replies"}
        </button>
      ) : null}
      {open ? (
        <div className="ml-10 mt-2 space-y-3">
          {replies.map((reply) => (
            <CommentRow key={reply.id} comment={reply} canPin={false} mine={mine} paper={paper} onReply={onReply} onChange={onChange} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function CommentRow({
  comment,
  canPin,
  mine,
  paper,
  onReply,
  onChange,
}: {
  comment: CommentDTO;
  canPin: boolean;
  mine?: string;
  paper: boolean;
  onReply: (id: string) => void;
  onChange: () => void;
}) {
  const [liked, setLiked] = useState(comment.liked);
  const [count, setCount] = useState(comment.likeCount);
  const [down, setDown] = useState(false);
  const soft = paper ? "text-ink-soft" : "text-muted";
  const name = paper ? "text-ink" : "";
  return (
    <div className="flex gap-2">
      <Link to="/u/$username" params={{ username: comment.username }}>
        <Avatar name={comment.displayName} url={comment.avatarUrl} size="sm" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className={`text-xs font-semibold ${soft}`}>
          <Link to="/u/$username" params={{ username: comment.username }} className={name}>
            {comment.displayName}
          </Link>
          {comment.isVerified ? <BadgeCheck className="ml-1 inline h-3.5 w-3.5 fill-sky-500 text-white" /> : null}
          {comment.pinned ? <Pin className="ml-1 inline h-3.5 w-3.5 text-accent" /> : null}
        </p>
        <p className={`text-sm ${paper ? "text-ink" : "text-fg"}`}>{comment.body}</p>
        <div className={`mt-1 flex items-center gap-3 text-xs ${soft}`}>
          <span>{comment.timeLabel}</span>
          <button type="button" className="font-semibold" onClick={() => onReply(comment.parentId ? comment.parentId : comment.id)}>
            Reply
          </button>
          {canPin ? (
            <button
              type="button"
              onClick={() => {
                pinComment({ data: { id: comment.id } })
                  .then(onChange)
                  .catch((error) => toast.error(fail(error)));
              }}
            >
              {comment.pinned ? "Unpin" : "Pin"}
            </button>
          ) : null}
          {mine === comment.userId || canPin ? (
            <button
              type="button"
              aria-label="Delete comment"
              onClick={() => {
                deleteComment({ data: { id: comment.id } })
                  .then(onChange)
                  .catch((error) => toast.error(fail(error)));
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>
      <div className={`flex items-start gap-1 pt-1 text-xs ${soft}`}>
        <button
          type="button"
          aria-label="Like comment"
          className="grid place-items-center"
          onClick={() => {
            toggleCommentLike({ data: { id: comment.id } })
              .then((res) => {
                setLiked(res.liked);
                setCount(res.likeCount);
              })
              .catch((error) => toast.error(fail(error)));
          }}
        >
          <Heart className={`h-4 w-4 ${liked ? "fill-pop text-pop" : ""}`} />
          <span>{count}</span>
        </button>
        <button type="button" aria-label="Dislike comment" className="grid h-8 w-8 place-items-center" onClick={() => setDown((value) => !value)}>
          <ThumbsDown className={`h-4 w-4 ${down ? "fill-ink text-ink" : ""}`} />
        </button>
      </div>
    </div>
  );
}
