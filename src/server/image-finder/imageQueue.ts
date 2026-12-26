import { productImageFinderService } from './productImageFinderService';
import { ProductImageJob } from '../../types';

export class ImageSearchQueue {
  private queue: { productId: string; jobId: string }[] = [];
  private activeJobs = new Map<string, ProductImageJob>();
  private completedJobs = new Map<string, ProductImageJob>();
  private isProcessing = false;
  private concurrency = 2; // Process up to 2 products in parallel
  private rateLimitDelayMs = 250;

  /**
   * Enqueues a product for background image finding
   */
  public enqueueProduct(productId: string): ProductImageJob {
    const existing = Array.from(this.activeJobs.values()).find((j) => j.productId === productId);
    if (existing) return existing;

    const jobId = `job-img-${productId}-${Date.now()}`;
    const job: ProductImageJob = {
      jobId,
      productId,
      productName: '',
      status: 'QUEUED',
      foundCandidatesCount: 0,
      topConfidence: 0,
      startedAt: new Date().toISOString(),
    };

    this.activeJobs.set(jobId, job);
    this.queue.push({ productId, jobId });

    // Kick off worker loop asynchronously
    this.processQueue().catch((err) => console.error('[ImageSearchQueue Worker Error]', err));

    return job;
  }

  /**
   * Bulk enqueues multiple products (Requirement 17: Batch Image Search)
   */
  public enqueueBatch(productIds: string[]): ProductImageJob[] {
    const jobs: ProductImageJob[] = [];
    for (const pid of productIds) {
      jobs.push(this.enqueueProduct(pid));
    }
    return jobs;
  }

  public getJob(jobId: string): ProductImageJob | undefined {
    return this.activeJobs.get(jobId) || this.completedJobs.get(jobId);
  }

  public getQueueStats(): {
    queued: number;
    active: number;
    completed: number;
  } {
    return {
      queued: this.queue.length,
      active: Array.from(this.activeJobs.values()).filter((j) => j.status === 'PROCESSING').length,
      completed: this.completedJobs.size,
    };
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      while (this.queue.length > 0) {
        const batch = this.queue.splice(0, this.concurrency);
        if (batch.length === 0) break;

        await Promise.all(
          batch.map(async ({ productId, jobId }) => {
            const job = this.activeJobs.get(jobId);
            if (job) {
              job.status = 'PROCESSING';
            }

            try {
              const result = await productImageFinderService.findAndProcessProductImages(productId);
              if (job) {
                job.status = result.suggestions.length > 0 ? 'COMPLETED' : 'MISSING';
                job.foundCandidatesCount = result.suggestions.length;
                job.topConfidence = result.topConfidence;
                job.assignedImageUrl = undefined; // Strictly NOT auto-assigned without admin approval
                job.completedAt = new Date().toISOString();
                job.productName = result.product.name_uz || result.product.nameUz || '';
              }
            } catch (err: any) {
              console.warn(`[ImageSearchQueue] Error processing product ${productId}:`, err);
              if (job) {
                job.status = 'FAILED';
                job.error = err.message || 'Rasm qidirishda xatolik';
                job.completedAt = new Date().toISOString();
              }
            } finally {
              if (job) {
                this.activeJobs.delete(jobId);
                this.completedJobs.set(jobId, job);
              }
            }
          })
        );

        if (this.queue.length > 0) {
          await new Promise((resolve) => setTimeout(resolve, this.rateLimitDelayMs));
        }
      }
    } finally {
      this.isProcessing = false;
    }
  }
}

export const imageSearchQueue = new ImageSearchQueue();
