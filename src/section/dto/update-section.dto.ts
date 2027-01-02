import { IsString, Matches, ValidateIf } from "class-validator";

export class UpdateSectionDto {
  @ValidateIf((dto: UpdateSectionDto) => dto.name !== undefined)
  @IsString()
  @Matches(/\S/, { message: "name should not be empty" })
  name?: string;
}
