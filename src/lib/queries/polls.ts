import type { Poll, PollOption, PollMedia, Message } from '$lib/types/models';
import { queryClient } from '$lib/query';
import { polls } from '$lib/stores/polls';

export const pollKeys = {
  all: ['polls'] as const,
  detail: (messageId: number) => [...pollKeys.all, messageId] as const,
};

export function extractPollFromMessage(message: Message): { poll: Poll; options: PollOption[]; hasVoted: boolean } | null {
  if (!message.media || message.media.length === 0) return null;
  
  const pollMedia = message.media.find(m => m.type === 'Poll');
  if (!pollMedia) return null;
  
  const pollMediaData = pollMedia;
  
  const poll: Poll = {
    id: pollMediaData.id ?? pollMediaData.options.find((o) => typeof o.poll_id === 'number')?.poll_id ?? 0,
    chat_id: message.chat_id,
    message_id: message.id,
    question: pollMediaData.question,
    allows_multiple: pollMediaData.allows_multiple,
    anonymous: pollMediaData.anonymous,
    is_quiz: pollMediaData.is_quiz,
    explanation: pollMediaData.explanation || null,
    is_closed: Boolean(pollMediaData.is_closed),
    created_at: message.created_at,
    allow_revote: pollMediaData.allow_revote
  };
  
  const options: PollOption[] = pollMediaData.options.map((opt) => ({
    id: opt.id,
    text: opt.text,
    votes_count: opt.votes_count || 0,
    is_correct: opt.is_correct,
    voters: opt.voters
  }));
  
  const hasVoted = pollMediaData.has_voted || false;
  
  return { poll, options, hasVoted };
}

export function storePollFromMessage(message: Message, currentUserId: number | null) {
  const pollData = extractPollFromMessage(message);
  if (!pollData) {
    return;
  }
  
  const { poll, options, hasVoted } = pollData;
  
  const pollMedia = message.media?.find(m => m.type === 'Poll') as PollMedia;
  const userVotedOptions = pollMedia.user_voted_options || [];
  
  polls.setPoll(message.id, { poll, options });
  
  if (hasVoted && currentUserId && userVotedOptions.length > 0) {   
    polls.setUserVoteData(message.id, currentUserId, userVotedOptions, hasVoted);
  }
}

export function updatePollInCache(messageId: number, data: { poll?: Poll; options?: PollOption[] }) {
  queryClient.setQueryData(
    pollKeys.detail(messageId),
    (oldData: { poll: Poll; options: PollOption[] } | undefined) => {
      if (!oldData) return oldData;
      
      return {
        poll: data.poll || oldData.poll,
        options: data.options || oldData.options,
      };
    }
  );
}

