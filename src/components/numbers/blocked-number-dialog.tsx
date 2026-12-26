import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { numbersApi } from '@/lib/api/endpoints';
import { apiErrorMessage } from '@/lib/api/errors';
import { dayOrTime } from '@/lib/format';
import { useNumberName } from '@/lib/hooks/use-inbox-data';
import { useNow } from '@/lib/hooks/use-now';
import { isBlocked } from '@/lib/number-problems';
import type { WhatsAppNumber } from '@/types/api';
import { StepsDialog } from './steps-dialog';

const META_SUPPORT = 'https://business.facebook.com/business-support-home/';

/** WhatsApp stopped a number from sending. Only WhatsApp can end that. */
export function BlockedNumberDialog({ number, onClose }: { number: WhatsAppNumber; onClose: () => void }): JSX.Element {
  const qc = useQueryClient();
  const name = useNumberName(number);
  const now = useNow();
  const [until] = useState(number.outage?.until); // the title stays the same while it closes
  const end = until ? ` until ${dayOrTime(until, now)}` : '';

  const check = useMutation({
    mutationFn: async () => {
      await numbersApi.checkAgain(number.id);
      return qc.fetchQuery({ queryKey: ['whatsapp-numbers'], queryFn: numbersApi.list, staleTime: 0 });
    },
    onSuccess: (all) => {
      const after = all.find((n) => n.id === number.id);
      if (after && isBlocked(after)) return void toast(`WhatsApp still blocks ${name}`);
      toast.success(`${name} is no longer blocked`);
      onClose();
    },
    onError: (err) => toast.error(apiErrorMessage(err, 'Meta did not answer. Try again in a moment.')),
  });

  return (
    <StepsDialog
      title={`WhatsApp has blocked ${name}${end}`}
      description={`You can’t send from it${until ? ' until then' : ''}. New messages may still arrive here, and your chats are safe.`}
      steps={[
        'Open Meta’s page for this number. It says why.',
        'Is it a mistake? Ask for a review there.',
        'Meanwhile, reach urgent customers by phone or email.',
      ]}
      note="Connecting the number again does not help. When WhatsApp lifts the block, this warning goes away."
      onClose={onClose}
    >
      <Button variant="outline" busy={check.isPending} onClick={() => check.mutate()}>
        {check.isPending && <Loader2 className="animate-spin" />}
        Check again
      </Button>
      <Button asChild>
        <a href={META_SUPPORT} target="_blank" rel="noreferrer noopener">
          Open Meta’s page <ExternalLink aria-hidden="true" />
        </a>
      </Button>
    </StepsDialog>
  );
}
