import { toast } from 'sonner';

export async function copyText(text: string, said = 'Text copied'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(said);
  } catch {
    toast.error('The browser did not allow copying. Select it and copy it yourself.');
  }
}
