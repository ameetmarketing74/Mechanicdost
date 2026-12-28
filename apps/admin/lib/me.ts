'use client';

import { createContext, useContext } from 'react';

/** The signed-in staff member, for hiding what their role cannot do. */
export const Me = createContext<{ role: string; name: string }>({ role: '', name: '' });
export const useMe = () => useContext(Me);
