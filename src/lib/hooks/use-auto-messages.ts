import { useQuery } from '@tanstack/react-query';
import { configApi } from '@/lib/api/endpoints';

/** Whether we send welcome and away messages at all. Undefined: not known yet. */
export function useAutoMessagesOn(): boolean | undefined {
  const { data, isPending } = useQuery({ queryKey: ['public-config'], queryFn: configApi.get });
  return isPending ? undefined : !!data?.autoMessages?.enabled;
}
