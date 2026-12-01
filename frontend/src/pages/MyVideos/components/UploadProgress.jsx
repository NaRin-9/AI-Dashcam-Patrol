import { Flex, Progress } from 'antd'

export default function UploadProgress({ percent, status = 'normal', label }) {
  const safePercent = Math.min(100, Math.max(0, Number(percent) || 0))

  return (
    <Flex gap="small" vertical className="video-upload-progress-stack">
      <Progress
        percent={safePercent}
        status={status}
        aria-label={label}
      />
    </Flex>
  )
}
