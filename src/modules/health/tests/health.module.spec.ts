import { MikroOrmModule } from "@mikro-orm/nestjs";
import { MODULE_METADATA } from "@nestjs/common/constants";
import { JobPosting } from "../../jobs/entities/job-posting.entity";
import { HealthModule } from "../health.module";

describe("HealthModule", () => {
  it("registers a repository so HealthController can resolve the database connection", () => {
    const imports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, HealthModule) as readonly unknown[];

    expect(imports).toEqual(expect.arrayContaining([
      expect.objectContaining({
        module: MikroOrmModule,
        providers: expect.arrayContaining([
          expect.objectContaining({ provide: expect.stringContaining(JobPosting.name) }),
        ]),
      }),
    ]));
  });
});
