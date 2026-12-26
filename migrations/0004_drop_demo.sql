-- Demo catalog is not for real accounts. A new person starts empty and signs up.

delete from gifts where from_id like 'seed:%' or to_id like 'seed:%' or live_id like 'live-%';
delete from live_chats where user_id like 'seed:%' or live_id like 'live-%';
delete from live_bans where user_id like 'seed:%' or live_id like 'live-%';
delete from live_viewers where user_id like 'seed:%' or live_id like 'live-%';
delete from lives where host_id like 'seed:%' or id like 'live-%';
delete from comment_likes where user_id like 'seed:%' or comment_id like 'seed-%';
delete from comments where user_id like 'seed:%' or id like 'seed-%' or video_id like 'seed-%';
delete from notifications where user_id like 'seed:%' or actor_id like 'seed:%' or entity_id like 'seed-%';
delete from audit_logs where actor_id like 'seed:%' or id = 'audit-seed';
delete from reports where reporter_id like 'seed:%' or target_id like 'seed%' or target_id like 'live-%';
delete from messages where sender_id like 'seed:%';
delete from conversation_members where user_id like 'seed:%';
delete from likes where user_id like 'seed:%' or video_id like 'seed-%';
delete from saves where user_id like 'seed:%' or video_id like 'seed-%';
delete from views where user_id like 'seed:%' or video_id like 'seed-%';
delete from dismissals where user_id like 'seed:%' or video_id like 'seed-%';
delete from follows where follower_id like 'seed:%' or following_id like 'seed:%';
delete from blocks where blocker_id like 'seed:%' or blocked_id like 'seed:%';
delete from video_tags where video_id like 'seed-%';
delete from profile_views where viewer_id like 'seed:%' or profile_id like 'seed:%';
delete from videos where id like 'seed-%' or user_id like 'seed:%' or repost_of like 'seed-%';
delete from profiles where user_id like 'seed:%';
