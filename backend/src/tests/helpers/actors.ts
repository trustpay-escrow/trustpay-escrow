import jwt from 'jsonwebtoken';
import { Keypair } from '@stellar/stellar-sdk';
import { env } from '../../config/env.js';

export const CLIENT = Keypair.random().publicKey();
export const FREELANCER = Keypair.random().publicKey();
export const ARBITER = Keypair.random().publicKey();
export const OUTSIDER = Keypair.random().publicKey();

export const USERS = [
  { id: 'user-client', stellar_address: CLIENT, role: 'user' },
  { id: 'user-freelancer', stellar_address: FREELANCER, role: 'user' },
  { id: 'user-arbiter', stellar_address: ARBITER, role: 'user' },
  { id: 'user-outsider', stellar_address: OUTSIDER, role: 'user' },
];

export function bearer(address: string, role = 'user'): string {
  const token = jwt.sign(
    { sub: address, role, is_client: true, is_freelancer: true },
    env.jwtSecret,
    { expiresIn: '1h' }
  );
  return `Bearer ${token}`;
}
