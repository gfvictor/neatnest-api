import {
  IsName,
  IsOmittable,
} from "@neatnest/common/decorators/validation.decorator";

export class UpdateSectionDto {
  @IsOmittable()
  @IsName()
  name?: string;
}
