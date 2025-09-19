import { Injectable, BadRequestException, InternalServerErrorException, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { DocumentEntity } from './schemas/document.schema';
import { Model, Types } from 'mongoose';

// LangChain + Gemini
import { ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings } from '@langchain/google-genai';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { StructuredOutputParser } from '@langchain/core/output_parsers';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';

// Vector store
import { MemoryVectorStore } from 'langchain/vectorstores/memory';
import PdfParse from 'pdf-parse';

@Injectable()
export class DocumentService {
    private llm: ChatGoogleGenerativeAI;
    private parser: StructuredOutputParser<any>;
    private embeddings: GoogleGenerativeAIEmbeddings;

    constructor(
        @InjectModel(DocumentEntity.name)
        private documentModel: Model<DocumentEntity & { _id: Types.ObjectId }>,
        private configService: ConfigService,
    ) {
        this.llm = new ChatGoogleGenerativeAI({
            model: 'gemini-1.5-flash',
            apiKey: this.configService.get<string>('GOOGLE_API_KEY'),
            temperature: 0.7,
        });

        this.embeddings = new GoogleGenerativeAIEmbeddings({
            apiKey: this.configService.get<string>('GOOGLE_API_KEY'),
            model: 'text-embedding-004',
        });

        this.parser = StructuredOutputParser.fromZodSchema(
            z.object({
                summary: z.string().describe('Executive summary in 3–5 sentences'),
                highlights: z.array(z.string()).describe('5–8 key bullet-point highlights'),
                category: z.string().describe("Document's category"),
            }),
        );
    }

    async uploadAndParse(file: Express.Multer.File): Promise<{
        documentId: string;
        summary: string;
        highlights: string[];
        category: string;
    }> {
        if (!file) throw new BadRequestException('No file provided');

        try {
            const parsed = await PdfParse(file.buffer);

            if (!parsed.text || parsed.text.trim().length === 0) {
                throw new BadRequestException('Could not extract text from PDF');
            }

            // Run analysis synchronously
            const analysis = await this.analyzeDocument(parsed.text);

            // Save to DB with results
            const doc = new this.documentModel({
                filename: file.originalname,
                mimetype: file.mimetype,
                size: file.size,
                text: parsed.text,
                summary: analysis.summary,
                highlights: analysis.highlights,
                category: analysis.category,
                status: 'analyzed',
            });
            const saved = await doc.save();

            // Return both docId and results to frontend
            return {
                documentId: saved._id.toString(),
                summary: analysis.summary,
                highlights: analysis.highlights,
                category: analysis.category,
            };
        } catch (err) {
            console.error('Error uploading and parsing PDF:', err);
            if (err instanceof BadRequestException) throw err;
            throw new InternalServerErrorException('Failed to process document');
        }
    }

    private async analyzeDocument(text: string): Promise<{
        summary: string;
        highlights: string[];
        category: string;
    }> {
        try {
            const formatInstructions = this.parser.getFormatInstructions();

            const prompt = `
                You are analyzing a document. Based strictly on its content:

                1. Write an executive summary in 3–5 sentences.
                2. List 5–8 key bullet-point highlights.
                3. State the document's category (e.g., research paper, business report, user manual).

            ${formatInstructions}

            Document:
            ${text.substring(0, 8000)}
            `;

            const res = await this.llm.invoke([
                ['system', 'You are a helpful assistant.'],
                ['human', prompt],
            ]);

            const raw =
                typeof res.content === 'string'
                    ? res.content
                    : JSON.stringify(res.content);

            const parsed: any = await this.parser.parse(raw);

            return {
                summary: parsed.summary,
                highlights: parsed.highlights,
                category: parsed.category,
            };
        } catch (err) {
            console.error('Error analyzing document with Gemini:', err);
            throw new InternalServerErrorException('Failed to analyze document');
        }
    }

    async askQuestion(documentId: string, question: string): Promise<string> {
        const doc = await this.documentModel.findById(documentId);
        if (!doc) throw new NotFoundException('Document not found');
        if (!doc.text) throw new BadRequestException('Document has no text');

        // 1. Split text into chunks
        const splitter = new RecursiveCharacterTextSplitter({
            chunkSize: 1500, // bigger context
            chunkOverlap: 250,
        });
        const chunks = await splitter.createDocuments([doc.text]);

        // 2. Build vector store
        const vectorStore = await MemoryVectorStore.fromDocuments(chunks, this.embeddings);

        // 3. Retrieve top 5 relevant chunks
        const retriever = vectorStore.asRetriever(5);
        const relevantDocs = await retriever.getRelevantDocuments(question);

        if (!relevantDocs || relevantDocs.length === 0) {
            return 'The document does not provide an answer.';
        }

        // 4. Prepare context
        const context = relevantDocs.map(d => d.pageContent).join('\n---\n');

        // 5. Prompt: encourage Gemini to extract relevant info
        const prompt = `
        You are answering a user’s question based strictly on the provided document context. 

        Rules:
        - Always format the answer in **Markdown**.
        - Use bullet points for lists.
        - Wrap code in \`\`\`sql or \`\`\` where appropriate.
        - Use **bold** for emphasis.
        - If no relevant information exists, reply with exactly: "The document does not provide an answer."

            Context:
            ${context}

            Question: ${question}

            Answer (in Markdown):
            `;


        const res = await this.llm.invoke([
            ['system', 'You are a helpful assistant that only uses the provided document context.'],
            ['human', prompt],
        ]);

        return typeof res.content === 'string' ? res.content : JSON.stringify(res.content);
    }

}












// document/document.service.ts
// import { Injectable, BadRequestException, InternalServerErrorException } from '@nestjs/common';
// import { InjectModel } from '@nestjs/mongoose';
// import { Model, Types } from 'mongoose';
// import PdfParse from 'pdf-parse';
// import { DocumentEntity } from './schemas/document.schema';
// import { AnalysisService } from './services/analysis.service';

// @Injectable()
// export class DocumentService {
//     constructor(
//         @InjectModel(DocumentEntity.name)
//         private documentModel: Model<DocumentEntity & { _id: Types.ObjectId }>,
//         private readonly analysisService: AnalysisService,
//     ) { }

//     async uploadAndParse(file: Express.Multer.File) {
//         if (!file) throw new BadRequestException('No file provided');

//         try {
//             const parsed = await PdfParse(file.buffer);

//             if (!parsed.text?.trim()) {
//                 throw new BadRequestException('Could not extract text from PDF');
//             }

//             // delegate LLM work
//             const analysis = await this.analysisService.analyze(parsed.text);

//             const doc = new this.documentModel({
//                 filename: file.originalname,
//                 mimetype: file.mimetype,
//                 size: file.size,
//                 text: parsed.text,
//                 ...analysis,
//                 status: 'analyzed',
//             });

//             const saved = await doc.save();

//             return {
//                 documentId: saved._id.toString(),
//                 ...analysis,
//             };
//         } catch (err) {
//             console.error('Error uploading and parsing PDF:', err);
//             throw new InternalServerErrorException('Could not extract text from PDF.Failed to process document');
//         }
//     }

//     async findById(documentId: string) {
//         return this.documentModel.findById(documentId);
//     }
// }
