import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ManualRepository } from '../db/repository';
import type { FileStore } from '../services/fileStore';

export type Hook = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

export interface AppDeps {
  repo: ManualRepository;
  store: FileStore;
  auth: {
    /** Read roles (admin, manuales_admin, manuales_invitado), Authorization header only. */
    read: Hook;
    /** Read roles, header or ?token= (for <img>, which cannot send headers). */
    readMedia: Hook;
    /** Write roles (admin, manuales_admin). */
    write: Hook;
  };
  logger?: boolean;
}

export const API_PREFIX = '/manuales/api';
