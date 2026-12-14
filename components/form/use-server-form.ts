"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { FormState } from "@/lib/form-state";

/**
 * Submits a form to a server action inside a transition. Unlike `<form action>`, the inputs keep
 * their values when the action returns an error.
 */
export function useServerForm<T = FormState>(action: (formData: FormData) => Promise<T>) {
  const [state, setState] = useState<T>();
  const [pending, startTransition] = useTransition();
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await action(formData);
      startTransition(() => setState(result));
    });
  };
  return { state, pending, onSubmit, reset: () => setState(undefined) };
}
