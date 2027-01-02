import { IsInt, IsOptional, IsString, Min } from "class-validator";
import { IsName } from "@neatnest/common/decorators/validation.decorator";

export class CreateObjectDto {
  @IsName()
  name: string;

  @IsInt()
  @Min(0)
  quantity: number;

  @IsString()
  @IsOptional()
  category?: string;

  @IsString()
  containerId: string;
}
