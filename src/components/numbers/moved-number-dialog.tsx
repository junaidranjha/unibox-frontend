import { Button } from '@/components/ui/button';
import { useNumberName } from '@/lib/hooks/use-inbox-data';
import { phoneWith } from '@/lib/phone-app';
import { formatPhone } from '@/lib/utils';
import type { WhatsAppNumber } from '@/types/api';
import { StepsDialog } from './steps-dialog';

/** What to do about a change on the phone that connecting the number again would not undo. */
export function MovedNumberDialog({
  number,
  onGoOn,
  onClose,
}: {
  number: WhatsAppNumber;
  onGoOn: () => void;
  onClose: () => void;
}): JSX.Element {
  const name = useNumberName(number);
  const isNew = number.outage?.cause === 'NUMBER_CHANGED';
  const phone = ['the phone', phoneWith(number)].filter(Boolean).join(' ');
  const steps = isNew
    ? [
        'Connect the new number. It gets its own place in the sidebar.',
        `Tell your customers. Messages to ${formatPhone(number.displayPhone).replaceAll(' ', '\u00a0') || 'the old number'} may not reach you.`,
        'When you no longer need it, turn the old number off under Numbers.',
      ]
    : [
        `On ${phone}, install WhatsApp Business.`,
        'Open it and register the same number. It offers to take your chats along.',
        'Come back here and connect it again.',
      ];
  return (
    <StepsDialog
      title={isNew ? `${name} has a new number` : `Bring ${name} back`}
      description={
        isNew
          ? 'WhatsApp Business on the phone now uses another number. Your old chats stay here.'
          : 'This number moved to the personal WhatsApp app, which cannot be connected. Your chats are safe here.'
      }
      steps={steps}
      note={isNew ? undefined : 'Until then, customers’ messages arrive in the WhatsApp app on that phone.'}
      onClose={onClose}
    >
      <Button variant="outline" onClick={onClose}>
        Close
      </Button>
      <Button onClick={onGoOn}>{isNew ? 'Connect the new number' : 'It is moved back'}</Button>
    </StepsDialog>
  );
}
