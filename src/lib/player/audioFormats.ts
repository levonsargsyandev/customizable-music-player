// No server-only imports here (unlike transcode.ts) — this list is safe to
// import from client components too.
export const SUPPORTED_AUDIO_EXTENSIONS = [".mp3", ".wav", ".wma", ".aac", ".m4a", ".flac", ".ogg", ".aiff"];

// Video containers are accepted too — the transcode step (see
// transcode.ts) always forces an MP3 output and explicitly maps only the
// audio stream, so uploading a video just extracts its soundtrack as a
// normal track; no video is ever stored or served. .webm and .mp4 also
// double as MediaRecorder's mic-recording output container (webm/opus in
// Chrome & Firefox, mp4/aac in Safari) — recordings go through this exact
// same pipeline.
export const SUPPORTED_VIDEO_EXTENSIONS = [".mp4", ".mov", ".m4v", ".avi", ".mkv", ".wmv", ".webm"];

export const SUPPORTED_UPLOAD_EXTENSIONS = [...SUPPORTED_AUDIO_EXTENSIONS, ...SUPPORTED_VIDEO_EXTENSIONS];
