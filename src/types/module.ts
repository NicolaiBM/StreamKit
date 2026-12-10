import type { NavigationContext } from "../services/navigation";

export interface Module {
    readonly id: string;
    readonly name: string;

    shouldActivate(context: NavigationContext): boolean;

    activate(context: NavigationContext): void;

    deactivate(): void;
}