import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { getCurrentUser, type User } from "./auth";

export function useAuthRequired() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isChecking, setIsChecking] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((currentUser) => {
        if (cancelled) return;
        setUser(currentUser);
        setIsAuthenticated(currentUser !== null);
        setIsChecking(false);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setAuthError(cause);
        setIsChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { isAuthenticated, isChecking, user, authError };
}

export function useForm<T extends object>(
  initialValues: T,
  onSubmit: (values: T) => void | Promise<void>,
) {
  const [values, setValues] = useState(initialValues);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: value }) as T);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await onSubmit(values);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleBlur = () => undefined;

  return { values, handleChange, handleBlur, handleSubmit, isSubmitting };
}
