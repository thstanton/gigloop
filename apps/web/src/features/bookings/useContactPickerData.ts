import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiPost } from '@/lib/api';
import { useContacts } from '@/lib/hooks/useContacts';
import { useRoleVocabulary } from '@/lib/hooks/useRoleVocabulary';
import { toContactPayload } from '@/features/contacts/ContactForm';
import type { ContactFormValues } from '@/features/contacts/ContactForm';
import type { Contact } from '@/types/api';

interface CreateContactVariables {
  values: ContactFormValues;
  extraPayload?: Record<string, unknown>;
}

/** Query and mutation ownership for the booking contact pickers; the combobox stays presentational. */
export function useContactPickerData() {
  const queryClient = useQueryClient();
  const { data: contacts = [] } = useContacts();
  const roleVocabulary = useRoleVocabulary();
  const createMutation = useMutation({
    mutationFn: ({ values, extraPayload }: CreateContactVariables) =>
      apiPost<Contact>('/contacts', {
        ...toContactPayload(values),
        ...extraPayload,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
    // Refresh stale contacts after a failure; ContactCombobox keeps the form open and ContactForm
    // renders the mutation's inline error state.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['contacts'] });
    },
  });

  return {
    contacts,
    roleVocabulary,
    createContact: (values: ContactFormValues, extraPayload?: Record<string, unknown>) =>
      createMutation.mutateAsync({ values, extraPayload }),
    createPending: createMutation.isPending,
    createError: createMutation.isError,
  };
}
