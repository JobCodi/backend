import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@mikro-orm/nestjs";
import type { EntityRepository, FilterQuery } from "@mikro-orm/core";
import type {
  CriteriaQuery,
  JobPosting as JobPostingDto,
  NormalizedPosting,
  PageRequest,
} from "@jobcodi/contracts";
import { JobPosting } from "./entities/job-posting.entity";
import { JobNotFoundException } from "../../common/exceptions/domain.exception";
import { decodeOffsetCursor, encodeOffsetCursor } from "../../common/utils/cursor.util";

export interface JobSearchResult {
  readonly items: readonly JobPostingDto[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

const OPEN_STATUSES = ["open", "likely_closed"] as const;

type EmploymentType = Exclude<JobPostingDto["employmentType"], null>;
type ExperienceLevel = JobPostingDto["experienceLevels"][number];
type ExperienceRequirementKind = JobPostingDto["experienceRequirementKind"];
type WorkMode = JobPostingDto["workModes"][number];
type WorkScheduleFlag = JobPostingDto["workScheduleFlags"][number];
type ExclusionFlag = JobPostingDto["exclusionFlags"][number];

const EMPLOYMENT_TYPES = new Set<EmploymentType>([
  "FULL_TIME",
  "CONTRACT",
  "CONVERSION_INTERN",
  "EXPERIENCE_INTERN",
  "PROJECT",
]);
const EXPERIENCE_LEVELS = new Set<ExperienceLevel>([
  "ENTRY",
  "YEAR_1",
  "YEAR_2",
  "YEAR_3",
  "YEAR_4_TO_5",
  "YEAR_6_TO_8",
  "YEAR_9_PLUS",
  "ANY",
]);
const EXPERIENCE_REQUIREMENT_KINDS = new Set<ExperienceRequirementKind>([
  "ENTRY",
  "ANY",
  "RANGE",
  "MINIMUM",
  "MAXIMUM",
  "UNSPECIFIED",
]);
const WORK_MODES = new Set<WorkMode>(["ONSITE", "HYBRID", "REMOTE"]);
const WORK_SCHEDULE_FLAGS = new Set<WorkScheduleFlag>(["DAYTIME", "FLEXIBLE", "SHIFT_NIGHT"]);
const EXCLUSION_FLAGS = new Set<ExclusionFlag>(["DISPATCH", "OUTSOURCED_ONSITE", "SHIFT_NIGHT", "RELOCATION"]);

function normalizeEnumValue<T extends string>(
  value: unknown,
  values: ReadonlySet<T>,
  fieldName: string,
  legacyValueMap: Readonly<Record<string, T>> = {},
): T {
  if (typeof value !== "string") {
    throw new TypeError(`${fieldName} must be a string.`);
  }
  const normalized = legacyValueMap[value] ?? value;
  if (!values.has(normalized as T)) {
    throw new TypeError(`${fieldName} has an unsupported value.`);
  }
  return normalized as T;
}

function normalizeEnumArray<T extends string>(
  value: unknown,
  values: ReadonlySet<T>,
  fieldName: string,
  legacyValueMap: Readonly<Record<string, T>> = {},
): T[] {
  if (!Array.isArray(value)) {
    throw new TypeError(`${fieldName} must be an array.`);
  }
  return value.map((item) => normalizeEnumValue(item, values, fieldName, legacyValueMap));
}

function normalizeEmploymentType(value: unknown): EmploymentType | null {
  if (value === null) {
    return null;
  }
  return normalizeEnumValue<EmploymentType>(value, EMPLOYMENT_TYPES, "employmentType", {
    INTERN: "EXPERIENCE_INTERN",
    TEMP: "CONTRACT",
  });
}

function normalizeExperienceLevels(value: unknown): ExperienceLevel[] {
  return normalizeEnumArray(value, EXPERIENCE_LEVELS, "experienceLevels", {
    INTERN: "ENTRY",
    JUNIOR: "YEAR_1",
  });
}

function normalizeExperienceRequirementKind(value: unknown): ExperienceRequirementKind {
  if (value === null) {
    return "UNSPECIFIED";
  }
  return normalizeEnumValue(value, EXPERIENCE_REQUIREMENT_KINDS, "experienceRequirementKind");
}

@Injectable()
export class JobsService {
  constructor(@InjectRepository(JobPosting) private readonly repo: EntityRepository<JobPosting>) {}

  toDto(entity: JobPosting, alsoFoundOn: readonly string[] = []): JobPostingDto {
    return {
      id: entity.id,
      title: entity.title,
      companyName: entity.companyName,
      companySize: (entity.companySize as JobPostingDto["companySize"]) ?? null,
      companySizeInferred: entity.companySizeInferred,
      jobFamily: (entity.jobFamily as JobPostingDto["jobFamily"]) ?? null,
      roles: entity.roles as JobPostingDto["roles"],
      regionCode: (entity.regionCode as JobPostingDto["regionCode"]) ?? null,
      regionDetail: entity.regionDetail,
      employmentType: normalizeEmploymentType(entity.employmentType),
      experienceLevels: normalizeExperienceLevels(entity.experienceLevels),
      experienceRequirementKind: normalizeExperienceRequirementKind(entity.experienceRequirementKind),
      minExperienceYears: entity.minExperienceYears,
      maxExperienceYears: entity.maxExperienceYears,
      workModes: normalizeEnumArray(entity.workModes, WORK_MODES, "workModes"),
      workScheduleFlags: normalizeEnumArray(entity.workScheduleFlags, WORK_SCHEDULE_FLAGS, "workScheduleFlags"),
      exclusionFlags: normalizeEnumArray(entity.exclusionFlags, EXCLUSION_FLAGS, "exclusionFlags"),
      salaryMin: entity.salaryMin,
      salaryMax: entity.salaryMax,
      salaryText: entity.salaryText,
      techStack: entity.techStack,
      url: entity.url,
      postedAt: entity.postedAt !== null ? entity.postedAt.toISOString() : null,
      closesAt: entity.closesAt !== null ? entity.closesAt.toISOString() : null,
      isRolling: entity.isRolling,
      status: entity.status as JobPostingDto["status"],
      sourceId: entity.sourceId,
      alsoFoundOn: [...alsoFoundOn],
    };
  }

  async get(id: string): Promise<JobPostingDto | null> {
    const entity = await this.repo.findOne({ id });
    return entity !== null ? this.toDto(entity) : null;
  }

  async getEntityOrThrow(id: string): Promise<JobPosting> {
    const entity = await this.repo.findOne({ id });
    if (entity === null) {
      throw new JobNotFoundException();
    }
    return entity;
  }

  /**
   * Filters that can be pushed down to SQL. `roles`/`techStack` use
   * Postgres array-overlap (`&&`) via MikroORM's `$overlap` operator —
   * unverified against a live database in this environment; see the final
   * report.
   */
  private buildWhere(query: CriteriaQuery): FilterQuery<JobPosting> {
    const conditions: FilterQuery<JobPosting>[] = [{ status: { $in: [...OPEN_STATUSES] } }];
    if (query.jobFamily !== null && query.jobFamily !== undefined) {
      conditions.push({ jobFamily: query.jobFamily });
    }
    if (query.companySizes.length > 0) {
      conditions.push({ companySize: { $in: [...query.companySizes] } });
    }
    if (query.regions.length > 0) {
      conditions.push({ regionCode: { $in: [...query.regions] } });
    }
    if (query.employmentTypes.length > 0) {
      conditions.push({ employmentType: { $in: [...query.employmentTypes] } });
    }
    if (query.selectedCrawlSites !== undefined && query.selectedCrawlSites.length > 0) {
      conditions.push({ sourceId: { $in: [...query.selectedCrawlSites] } });
    }
    if (query.roles.length > 0) {
      conditions.push({ roles: { $overlap: [...query.roles] } } as FilterQuery<JobPosting>);
    }
    return { $and: conditions } as FilterQuery<JobPosting>;
  }

  async count(query: CriteriaQuery): Promise<number> {
    return this.repo.count(this.buildWhere(query));
  }

  async search(query: CriteriaQuery, page: PageRequest): Promise<JobSearchResult> {
    const offset = decodeOffsetCursor(page.cursor);
    const where = this.buildWhere(query);
    const [entities, total] = await this.repo.findAndCount(where, {
      orderBy: { postedAt: "desc" },
      limit: page.limit,
      offset,
    });
    const hasMore = offset + entities.length < total;
    return {
      items: entities.map((entity) => this.toDto(entity)),
      nextCursor: hasMore ? encodeOffsetCursor(offset + entities.length) : null,
      hasMore,
    };
  }

  /**
   * Upserts normalized postings keyed by `(sourceId, sourceKey)`
   * (data-model.md's unique index), and computes each `dedupeKey`'s
   * duplicate group so the feed can show "found on N sites".
   */
  async upsertNormalized(sourceId: string, postings: readonly NormalizedPosting[]): Promise<JobPosting[]> {
    const saved: JobPosting[] = [];
    for (const posting of postings) {
      let entity = await this.repo.findOne({ sourceId, sourceKey: posting.sourceKey });
      if (entity === null) {
        entity = new JobPosting();
        entity.sourceId = sourceId;
        entity.sourceKey = posting.sourceKey;
        entity.firstSeenAt = new Date();
      }
      entity.dedupeKey = posting.dedupeKey;
      entity.title = posting.title;
      entity.companyName = posting.companyName;
      entity.companyNameRaw = posting.companyNameRaw;
      entity.companySize = posting.companySize;
      entity.companySizeInferred = posting.companySizeInferred;
      entity.jobFamily = posting.jobFamily;
      entity.roles = [...posting.roles];
      entity.regionCode = posting.regionCode;
      entity.regionDetail = posting.regionDetail;
      entity.employmentType = posting.employmentType;
      entity.experienceLevels = [...posting.experienceLevels];
      entity.experienceRequirementKind = posting.experienceRequirementKind;
      entity.minExperienceYears = posting.minExperienceYears;
      entity.maxExperienceYears = posting.maxExperienceYears;
      entity.workModes = [...posting.workModes];
      entity.workScheduleFlags = [...posting.workScheduleFlags];
      entity.exclusionFlags = [...posting.exclusionFlags];
      entity.salaryMin = posting.salaryMin;
      entity.salaryMax = posting.salaryMax;
      entity.salaryText = posting.salaryText;
      entity.techStack = [...posting.techStack];
      entity.keywords = [...posting.keywords];
      entity.url = posting.url;
      entity.postedAt = posting.postedAt;
      entity.closesAt = posting.closesAt;
      entity.isRolling = posting.isRolling;
      entity.contentHash = posting.contentHash;
      entity.status = "open";
      entity.missedCount = 0;
      entity.lastSeenAt = new Date();
      this.repo.getEntityManager().persist(entity);
      saved.push(entity);
    }
    await this.repo.getEntityManager().flush();
    return saved;
  }

  /** Finds every stored posting sharing a `dedupeKey`, for "also found on" and representative selection. */
  async findByDedupeKeys(dedupeKeys: readonly string[]): Promise<JobPosting[]> {
    if (dedupeKeys.length === 0) {
      return [];
    }
    return this.repo.find({ dedupeKey: { $in: [...dedupeKeys] } });
  }

  /** All postings matching `query`, uncapped-ish (used by the feed's scoring pass, not paginated REST output). */
  async findAllMatching(query: CriteriaQuery, cap = 1000): Promise<JobPosting[]> {
    return this.repo.find(this.buildWhere(query), { limit: cap });
  }
}
