import { Body, Controller, NotFoundException, Param, Post, UploadedFile, UseInterceptors } from '@nestjs/common';

import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentService } from './document.service';

@Controller('document')
export class DocumentController {
  constructor(private readonly documentService: DocumentService,
  ) { }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file', {
    limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
  }))
  async upload(@UploadedFile() file: Express.Multer.File) {
    return this.documentService.uploadAndParse(file);
  }

  @Post(':id/ask')
  async askQuestion(
    @Param('id') id: string,
    @Body('question') question: string,
  ) {
    if (!question) throw new NotFoundException('Question is required');
    return { answer: await this.documentService.askQuestion(id, question) };
  }

}
