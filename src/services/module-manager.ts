import type { Module } from "../types/module";
import type { NavigationContext } from "../sdk/navigation";

export class ModuleManager {
    private readonly modules = new Map<string, Module>();
    private readonly activeModules = new Set<string>();
    private readonly disabledModules = new Set<string>();

    private currentContext: NavigationContext | null = null;

    register(module: Module): void {
        if (this.modules.has(module.id)) {
            throw new Error(`Duplicate module ID: ${module.id}`);
        }

        this.modules.set(module.id, module);
    }

    setEnabled(id: string, enabled: boolean): void {
        if (!this.modules.has(id)) {
            throw new Error(`Unknown module ID: ${id}`);
        }

        if (enabled) {
            this.disabledModules.delete(id);
        } else {
            this.disabledModules.add(id);
        }

        if (this.currentContext !== null) {
            this.update(this.currentContext);
        }
    }

    update(context: NavigationContext): void {
        this.currentContext = context;

        for (const module of this.modules.values()) {
            const isActive = this.activeModules.has(module.id);

            try {
                const shouldActivate =
                    !this.disabledModules.has(module.id) &&
                    module.shouldActivate(context);

                if (shouldActivate && !isActive) {
                    module.activate(context);
                    this.activeModules.add(module.id);
                } else if (!shouldActivate && isActive) {
                    module.deactivate();
                    this.activeModules.delete(module.id);
                }
            } catch (error: unknown) {
                console.error(`[StreamKit] Module ${module.id}:`, error);
            }
        }
    }
}