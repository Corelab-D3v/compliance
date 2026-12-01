export class AppError extends Error {
	constructor(
		public message: string,
		public statusCode = 500,
		public code = "INTERNAL_ERROR",
	) {
		super(message);
		this.name = "AppError";
	}
}

export class NotFoundError extends AppError {
	constructor(resource: string, id?: string) {
		super(
			id ? `${resource} '${id}' not found` : `${resource} not found`,
			404,
			"NOT_FOUND",
		);
	}
}

export class ConflictError extends AppError {
	constructor(message: string) {
		super(message, 409, "CONFLICT");
	}
}

export class UnauthorizedError extends AppError {
	constructor(message = "Unauthorized") {
		super(message, 401, "UNAUTHORIZED");
	}
}

export class ForbiddenError extends AppError {
	constructor(message = "Forbidden") {
		super(message, 403, "FORBIDDEN");
	}
}

export class ServiceUnavailableError extends AppError {
	constructor(message: string, code = "SERVICE_UNAVAILABLE") {
		super(message, 503, code);
	}
}
