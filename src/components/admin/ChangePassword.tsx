import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { type Text, useSay } from '../../i18n/say';
import { ApiError, requestApi } from '../../lib/api/client';
import { type AuthSession, useAuthStore } from '../../stores/authStore';
import { Field } from '../forms/Field';
import { FormDialog } from '../forms/FormDialog';
import { MIN_STAFF_PASSWORD, PasswordInput } from '../forms/PasswordInput';

const REFUSED: Record<string, Text> = {
  WRONG_PASSWORD: 'The current password is wrong',
  WEAK_PASSWORD: 'This password is too easy to guess. Use different words, without the phone number.',
  SAME_PASSWORD: 'Choose a password that is different from the current one',
  LOCKED: 'Too many wrong tries. Try again in 15 minutes.',
};

export const ChangePassword: React.FC<{ onClose: () => void; onSaved: () => void }> = ({ onClose, onSaved }) => {
  const say = useSay();
  const acceptSession = useAuthStore((state) => state.acceptSession);
  const [current, setCurrent] = useState('');
  const [chosen, setChosen] = useState('');
  const [repeated, setRepeated] = useState('');
  const save = useMutation({
    mutationFn: async () => {
      try {
        return await requestApi<AuthSession>('/me/password', 'POST', { current_password: current, new_password: chosen });
      } catch (problem) {
        const text = problem instanceof ApiError ? REFUSED[problem.code] : undefined;
        throw text ? new Error(say(text)) : problem;
      }
    },
    onSuccess: (session) => { acceptSession(session); onSaved(); },
  });
  const different = repeated.length > 0 && repeated !== chosen;

  return (
    <FormDialog
      title={say('Change password')}
      description={say('You stay logged in here. Every other device is logged out.')}
      submitLabel={say('Change password')}
      save={save}
      disabled={!current || chosen.length < MIN_STAFF_PASSWORD || repeated !== chosen}
      onSubmit={() => save.mutate()}
      onClose={onClose}
    >
      <Field label={say('Current password')}>
        <PasswordInput label={say('Current password')} value={current} onChange={setCurrent} />
      </Field>
      <Field label={say('New password')} hint={say('At least {n} characters. Three or four unrelated words are easy to remember.', { n: MIN_STAFF_PASSWORD })}>
        <PasswordInput label={say('New password')} value={chosen} onChange={setChosen} minLength={MIN_STAFF_PASSWORD} />
      </Field>
      <Field label={say('New password again')} hint={different ? say('The two passwords are not the same') : undefined}>
        <PasswordInput label={say('New password again')} value={repeated} onChange={setRepeated} minLength={MIN_STAFF_PASSWORD} />
      </Field>
    </FormDialog>
  );
};
