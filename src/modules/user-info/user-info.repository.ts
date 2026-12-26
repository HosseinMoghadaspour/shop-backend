import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import type { CreateUserInput, UpdateUserInput } from "./user-info.schema.js";

export interface FindUserInfoParams {
  skip: number;
  take: number;
  search?: string;
  isActive?: boolean;
}

function buildUserInfoWhere(
  search?: string,
  isActive?: boolean,
): Prisma.UserInfoWhereInput {
  return {
    ...(isActive !== undefined && { IsActive: isActive }),
    ...(search
      ? {
          OR: [
            { RowName: { contains: search } },
            { Mobile: { contains: search } },
            { NationalCode: { contains: search } },
          ],
        }
      : {}),
  };
}

export async function findMany(params: FindUserInfoParams) {
  const { skip, take, search, isActive } = params;

  return prisma.userInfo.findMany({
    where: buildUserInfoWhere(search, isActive),
    skip,
    take,
    orderBy: {
      RowID: "desc",
    },
  });
}

export async function count(params: { search?: string; isActive?: boolean }) {
  return prisma.userInfo.count({
    where: buildUserInfoWhere(params.search, params.isActive),
  });
}

export async function findById(id: number) {
  return prisma.userInfo.findUnique({
    where: {
      RowID: id,
    },
  });
}

export async function create(
  data: CreateUserInput & { UserLoginPassword: string },
) {
  return prisma.userInfo.create({
    data: data as Prisma.UserInfoUncheckedCreateInput,
  });
}

export async function update(id: number, data: UpdateUserInput) {
  return prisma.userInfo.update({
    where: {
      RowID: id,
    },
    data,
  });
}

export async function remove(id: number) {
  return prisma.userInfo.delete({
    where: {
      RowID: id,
    },
  });
}

export async function updateActiveStatus(id: number, isActive: boolean) {
  return prisma.userInfo.update({
    where: {
      RowID: id,
    },
    data: {
      IsActive: isActive,
    },
  });
}
