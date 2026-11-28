import { z } from "zod";
import {
	DateTimeSchema,
	PaginatedResponse,
	PaginationQuerySchema,
	UuidSchema,
} from "@/shared/schemas/common.js";

export const UserSchema = z.object({
	id: UuidSchema,
	email: z.email(),
	name: z.string(),
	createdAt: DateTimeSchema,
	updatedAt: DateTimeSchema,
});

export const CreateUserBodySchema = z.object({
	email: z.email(),
	name: z.string().min(2).max(255),
});

export const UpdateUserBodySchema = z
	.object({
		name: z.string().min(2).max(255),
	})
	.partial();

export const UserParamsSchema = z.object({
	id: UuidSchema,
});

export const ListUsersQuerySchema = PaginationQuerySchema;
export const PaginatedUsersSchema = PaginatedResponse(UserSchema);

export type UserDto = z.infer<typeof UserSchema>;
export type CreateUserBody = z.infer<typeof CreateUserBodySchema>;
export type UpdateUserBody = z.infer<typeof UpdateUserBodySchema>;
export type UserParams = z.infer<typeof UserParamsSchema>;
export type ListUsersQuery = z.infer<typeof ListUsersQuerySchema>;
