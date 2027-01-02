import { IsName } from "@neatnest/common/decorators/validation.decorator";

export class CreateRoomDto {
  @IsName()
  name: string;
}
