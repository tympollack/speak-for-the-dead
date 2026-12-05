'use client';

import { useState } from 'react';
import { trackSftdEvent } from '@/lib/analytics';
import { buildShareUrl } from '@/lib/links';
import { PrimaryButton } from '@/components/canopy/primitives';

interface ShareButtonProps {
  storyId: string;
}

export default function ShareButton({ storyId }: ShareButtonProps) {
  const [copied, setCopied] = useState(false);
  const [isSharing, setIsSharing] = useState(false);

  const handleShare = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const destination = `${window.location.origin}/story/${storyId}`;
      const shareUrl = await buildShareUrl(destination, storyId);
      trackSftdEvent('story_share', { story_id: storyId });

      if (navigator.share) {
        await navigator.share({ title: 'A story from Speak for the Dead', url: shareUrl });
      } else {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      /* user cancelled share */
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <PrimaryButton
      testID="share-btn"
      variant="glass"
      size="sm"
      isLoading={isSharing}
      onPress={handleShare}
      style={{
        borderRadius: 9999,
        minHeight: 36,
        paddingHorizontal: 18,
      }}
    >
      {copied ? 'Link copied!' : 'Share this story'}
    </PrimaryButton>
  );
}
