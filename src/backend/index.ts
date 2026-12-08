// The one place that decides which data layer the UI talks to. Swap this for Supabase later.
import { localBackend } from './local';
import type { Backend } from '../types';

export const backend: Backend = localBackend;
