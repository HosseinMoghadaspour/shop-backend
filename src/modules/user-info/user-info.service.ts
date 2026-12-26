import { randomUUID } from "node:crypto";

import { hashAdminPassword } from "../../shared/utils/password.js";
import {
  count,
  create,
  findById,
  findMany,
  remove,
  update,
  updateActiveStatus,
} from "./user-info.repository.js";

import type { CreateUserInput, UpdateUserInput } from "./user-info.schema.js";

export async function getUsers(params: {
  page: number;
  limit: number;
  search?: string;
  isActive?: boolean;
}) {
  const { page, limit, search, isActive } = params;

  const skip = (page - 1) * limit;

  const [data, total] = await Promise.all([
    findMany({
      skip,
      take: limit,
      search,
      isActive,
    }),

    count({
      search,
      isActive,
    }),
  ]);

  return {
    data,

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}

export async function getUserById(id: number) {
  return findById(id);
}

export async function createUser(data: CreateUserInput) {
  // UserInfo.UserLoginPassword is NOT NULL in the legacy schema. When the
  // caller does not provide a password, store an unguessable hash so the
  // account can still be created and used through OTP login.
  const password = data.UserLoginPassword ?? randomUUID();

  return create({
    ...data,
    UserLoginPassword: hashAdminPassword(password),
  });
}

export async function updateUser(id: number, data: UpdateUserInput) {
  const updateData =
    data.UserLoginPassword !== undefined
      ? {
          ...data,
          UserLoginPassword: hashAdminPassword(data.UserLoginPassword),
        }
      : data;

  return update(id, updateData);
}

export async function deleteUser(id: number) {
  return remove(id);
}

export async function activateUser(id: number) {
  return updateActiveStatus(id, true);
}

export async function deactivateUser(id: number) {
  return updateActiveStatus(id, false);
}

export async function setUserActive(id: number, isActive: boolean) {
  return updateActiveStatus(id, isActive);
}
