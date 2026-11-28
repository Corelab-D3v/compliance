import { asClass, asValue, createContainer, InjectionMode } from "awilix";
import { CacheService } from "@/infra/cache/cache.service.js";
import { getRedis } from "@/infra/cache/client.js";
import { getDb } from "@/infra/db/client.js";
import { HandoffsController } from "@/modules/handoffs/controllers/handoffs.controller.js";
import { HandoffsRepository } from "@/modules/handoffs/repositories/handoffs.repository.js";
import { HandoffsService } from "@/modules/handoffs/services/handoffs.service.js";
import { InteractionsController } from "@/modules/interactions/controllers/interactions.controller.js";
import { InteractionsRepository } from "@/modules/interactions/repositories/interactions.repository.js";
import { InteractionsService } from "@/modules/interactions/services/interactions.service.js";

export const container = createContainer({
	injectionMode: InjectionMode.PROXY,
});

export function setupContainer() {
	container.register({
		// Infra
		db: asValue(getDb()),
		redis: asValue(getRedis()),
		cache: asClass(CacheService).singleton(),

		// Repositories
		interactionsRepository: asClass(InteractionsRepository).singleton(),
		handoffsRepository: asClass(HandoffsRepository).singleton(),

		// Services
		interactionsService: asClass(InteractionsService).singleton(),
		handoffsService: asClass(HandoffsService).singleton(),

		// Controllers
		interactionsController: asClass(InteractionsController).singleton(),
		handoffsController: asClass(HandoffsController).singleton(),
	});

	return container;
}
