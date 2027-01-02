import { Equals, IsInt, IsOptional, IsString, Min } from "class-validator";
import {
  IsName,
  IsOmittable,
} from "@neatnest/common/decorators/validation.decorator";

export class UpdateObjectDto {
  @IsOmittable()
  @IsName()
  name?: string;

  @IsOmittable()
  @IsInt()
  @Min(0)
  quantity?: number;

  @IsString()
  @IsOptional()
  category?: string | null;

  @IsOmittable()
  @Equals(null)
  image?: null;

  @IsOmittable()
  @IsString()
  containerId?: string;
}
