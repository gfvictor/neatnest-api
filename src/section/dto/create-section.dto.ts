import { IsString, Matches } from "class-validator";

export class CreateSectionDto {
  @IsString()
  @Matches(/\S/, { message: "name should not be empty" })
  name: string;
}
