import { Injectable } from "@nestjs/common";
import type { BuiltinCrawlPlugin, BuiltinCrawlPluginDescriptor } from "./builtin-crawl-plugin";
import { genericStaticListPlugin } from "./generic-static-list.plugin";

@Injectable()
export class BuiltinCrawlPluginRegistry {
  private readonly plugins = new Map<string, BuiltinCrawlPlugin<unknown>>([
    [genericStaticListPlugin.id, genericStaticListPlugin],
  ]);

  get(pluginId: string): BuiltinCrawlPlugin<unknown> | null {
    return this.plugins.get(pluginId) ?? null;
  }

  list(): readonly BuiltinCrawlPluginDescriptor[] {
    return [...this.plugins.values()].map((plugin) => ({ id: plugin.id, displayName: plugin.displayName }));
  }
}
