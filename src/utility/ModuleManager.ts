import { ModuleBase } from "@/modules/ModuleBase";

export default class ModuleManager {
    static modules: Map<string, ModuleBase> = new Map();

    static registerModule(module: ModuleBase): void {
        this.modules.set(module.getModuleName(), module);
    }

    static getModule<T>(moduleName: string): T | undefined {
        return this.modules.get(moduleName) as T;
    }

    static getAllModules(): ModuleBase[] {
        return Array.from(this.modules.values());
    }

    static getModulesCount(): number {
        return this.modules.size;
    }
}