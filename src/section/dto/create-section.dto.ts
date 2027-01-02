import { IsName } from "@neatnest/common/decorators/validation.decorator";

export class CreateSectionDto {
  @IsName()
  name: string;
}
