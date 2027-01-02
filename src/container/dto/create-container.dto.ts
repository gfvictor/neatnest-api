import { IsInt, IsOptional, IsString } from "class-validator";
import { IsName } from "@neatnest/common/decorators/validation.decorator";

export class CreateContainerDto {
  @IsName()
  name: string;

  @IsInt()
  @IsOptional()
  number?: number;

  @IsString()
  @IsOptional()
  roomId?: string;

  @IsString()
  @IsOptional()
  sectionId?: string;
}
