export function getVideoNotificationEvents(videos) {
  return (videos ?? []).flatMap((video) => {
    const uploaded = {
      id: `video:${video.id}:queued`,
      videoId: video.id,
      kind: 'queued',
      title: 'มีวิดีโอใหม่เข้ามา',
      message: video.name,
      timestamp: video.createdAt,
      timeMs: Date.parse(video.createdAt) || 0,
      sizeBytes: video.sizeBytes,
    }
    const events = [uploaded]

    if (video.status === 'processed' || video.status === 'failed') {
      const timestamp = video.processedAt || video.createdAt
      events.push({
        id: `video:${video.id}:${video.status}`,
        videoId: video.id,
        kind: video.status,
        title: video.status === 'processed' ? 'ประมวลผลวิดีโอเสร็จแล้ว' : 'ประมวลผลวิดีโอไม่สำเร็จ',
        message: video.name,
        timestamp,
        timeMs: Date.parse(timestamp) || 0,
        sizeBytes: video.sizeBytes,
      })
    }

    return events
  })
}
